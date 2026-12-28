package com.laymer.koowayy.authorization;

import com.laymer.koowayy.authentication.Viewer;
import com.laymer.koowayy.bootstrap.ShellController;
import jakarta.servlet.DispatcherType;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CsrfException;
import tools.jackson.databind.ObjectMapper;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
  @Bean
  SecurityFilterChain applicationSecurity(
      HttpSecurity http, ObjectMapper json, ObjectProvider<SharedAttempts> attempts)
      throws Exception {
    var shared = attempts.getIfAvailable();
    return http.csrf(csrf -> csrf.spa())
        .requestCache(cache -> cache.disable())
        .sessionManagement(session ->
            session.sessionFixation(fixation -> {
              // Delete the old database row so a delayed anonymous request cannot restore its ID.
              if (shared != null) fixation.newSession();
              else fixation.changeSessionId();
            }))
        .addFilterBefore(new LoginThrottle(shared), UsernamePasswordAuthenticationFilter.class)
        .formLogin(login ->
            login
                .loginPage("/login")
                .loginProcessingUrl("/api/v1/auth/login")
                .successHandler((request, response, auth) -> {
                  response.setContentType("application/json");
                  json.writeValue(response.getOutputStream(), Viewer.from(auth));
                })
                .failureHandler((request, response, failure) -> {
                  if (failure instanceof AuthenticationServiceException) {
                    ApiErrors.write(
                        response,
                        503,
                        "SERVICE_UNAVAILABLE",
                        "Sign-in is temporarily unavailable.");
                  } else {
                    ApiErrors.write(
                        response, 401, "INVALID_CREDENTIALS", "Invalid username or password.");
                  }
                }))
        .logout(logout ->
            logout
                .logoutUrl("/api/v1/auth/logout")
                .deleteCookies("JSESSIONID")
                .logoutSuccessHandler((request, response, auth) -> response.setStatus(204)))
        .exceptionHandling(errors ->
            errors
                .authenticationEntryPoint((request, response, failure) ->
                    ApiErrors.write(
                        response, 401, "AUTHENTICATION_REQUIRED", "Sign in to continue."))
                .accessDeniedHandler((request, response, failure) -> {
                  if (failure instanceof CsrfException) {
                    ApiErrors.write(
                        response,
                        403,
                        "INVALID_CSRF_TOKEN",
                        "Refresh the security token and try again.");
                  } else {
                    ApiErrors.write(response, 403, "ACCESS_DENIED", "Access denied.");
                  }
                }))
        .authorizeHttpRequests(requests ->
            requests
                .dispatcherTypeMatchers(DispatcherType.ERROR)
                .permitAll()
                .requestMatchers(
                    HttpMethod.GET,
                    "/api/v1/auth/csrf",
                    "/actuator/health",
                    "/actuator/health/readiness",
                    "/actuator/health/liveness")
                .permitAll()
                .requestMatchers(
                    HttpMethod.GET,
                    "/actuator/metrics/application.started.time",
                    "/actuator/metrics/application.ready.time",
                    "/actuator/metrics/hikaricp.connections.active",
                    "/actuator/metrics/hikaricp.connections.pending",
                    "/actuator/metrics/http.server.requests",
                    "/actuator/metrics/koowayy.query")
                .hasRole("VIEWER")
                .requestMatchers("/api/v1/**")
                .hasRole("VIEWER")
                .requestMatchers("/api/**", "/actuator/**", "/models/**", "/assets/**", "/error")
                .denyAll()
                .requestMatchers(
                    HttpMethod.GET,
                    "/",
                    "/index.html",
                    "/favicon.svg",
                    "/*.js",
                    "/*.css",
                    ShellController.CLIENT_ROUTE,
                    ShellController.DETAIL_ROUTE)
                .permitAll()
                .anyRequest()
                .denyAll())
        .build();
  }
}
