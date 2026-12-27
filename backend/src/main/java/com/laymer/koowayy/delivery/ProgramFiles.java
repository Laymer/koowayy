package com.laymer.koowayy.delivery;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import org.springframework.cache.concurrent.ConcurrentMapCache;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.CachingResourceResolver;
import org.springframework.web.servlet.resource.EncodedResourceResolver;
import org.springframework.web.servlet.resource.HttpResource;
import org.springframework.web.servlet.resource.ResourceResolverChain;

@Configuration(proxyBeanMethods = false)
class ProgramFiles implements WebMvcConfigurer, HandlerInterceptor {
  private static final String[] FILES = {"/*-*.js", "/*-*.css"};

  /** Every name contains a hash. The page that names these files is never stored. */
  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry
        .addResourceHandler(FILES)
        .addResourceLocations("classpath:/static/")
        .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
        .resourceChain(false)
        .addResolver(new NegotiatedCopies())
        .addResolver(new EncodedResourceResolver());
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(this).addPathPatterns(FILES);
  }

  /** Identity and conditional responses vary just like compressed copies. */
  @Override
  public boolean preHandle(
      HttpServletRequest request, HttpServletResponse response, Object handler) {
    response.addHeader(HttpHeaders.VARY, HttpHeaders.ACCEPT_ENCODING);
    return true;
  }

  /** Spring normally keys the cache by the set of codings, ignoring their quality values. */
  private static final class NegotiatedCopies extends CachingResourceResolver {
    NegotiatedCopies() {
      super(new ConcurrentMapCache("program-files"));
    }

    @Override
    protected Resource resolveResourceInternal(
        HttpServletRequest request,
        String path,
        List<? extends Resource> locations,
        ResourceResolverChain chain) {
      if (request == null) return super.resolveResourceInternal(null, path, locations, chain);
      String header =
          String.join(",", Collections.list(request.getHeaders(HttpHeaders.ACCEPT_ENCODING)));
      for (String coding : ContentCodings.preferred(header, List.of("br", "gzip", "identity"))) {
        // Give the cache and the encoded resource resolver the same single choice.
        var choice =
            new HttpServletRequestWrapper(request) {
              @Override
              public String getHeader(String name) {
                return HttpHeaders.ACCEPT_ENCODING.equalsIgnoreCase(name)
                    ? coding
                    : super.getHeader(name);
              }
            };
        Resource copy = super.resolveResourceInternal(choice, path, locations, chain);
        // Missing sidecars fall back to the original. Only send it if the client accepts it.
        if (copy == null || copy instanceof HttpResource || coding.equals("identity")) return copy;
      }
      throw new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE);
    }
  }
}
