package com.laymer.koowayy.bootstrap;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.EncodedResourceResolver;
import org.springframework.web.servlet.resource.HttpResource;
import org.springframework.web.servlet.resource.ResourceResolverChain;

@Configuration(proxyBeanMethods = false)
class ProgramFiles implements WebMvcConfigurer {
  /**
   * Every name contains a hash of the content, so browsers can keep these files without asking
   * again. The page that names them is never stored.
   */
  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry
        .addResourceHandler("/*-*.js", "/*-*.css")
        .addResourceLocations("classpath:/static/")
        .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
        .resourceChain(true)
        .addResolver(new SmallestCopy());
  }

  /**
   * The build has already compressed each file. Browsers name gzip first, which Spring would
   * follow, although the Brotli copy is smaller.
   */
  private static final class SmallestCopy extends EncodedResourceResolver {
    private final EncodedResourceResolver gzip = new EncodedResourceResolver();

    SmallestCopy() {
      setContentCodings(List.of("br"));
      gzip.setContentCodings(List.of("gzip"));
    }

    @Override
    protected Resource resolveResourceInternal(
        HttpServletRequest request,
        String path,
        List<? extends Resource> locations,
        ResourceResolverChain chain) {
      var brotli = super.resolveResourceInternal(request, path, locations, chain);
      return brotli instanceof HttpResource
          ? brotli
          : gzip.resolveResource(request, path, locations, chain);
    }
  }
}
