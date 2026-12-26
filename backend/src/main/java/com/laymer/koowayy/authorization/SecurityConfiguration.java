package com.laymer.koowayy.authorization;

import com.laymer.koowayy.bootstrap.ShellController;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {
  @Bean
  SecurityFilterChain applicationSecurity(HttpSecurity http) throws Exception {
    return http.authorizeHttpRequests(requests ->
            requests
                .requestMatchers(
                    HttpMethod.GET,
                    "/actuator/health",
                    "/actuator/health/readiness",
                    "/actuator/health/liveness")
                .permitAll()
                .requestMatchers("/api/**", "/actuator/**", "/models/**", "/assets/**", "/error")
                .denyAll()
                .requestMatchers(
                    HttpMethod.GET,
                    "/",
                    "/index.html",
                    "/favicon.svg",
                    "/*.js",
                    "/*.css",
                    ShellController.CLIENT_ROUTE)
                .permitAll()
                .anyRequest()
                .denyAll())
        .build();
  }
}
