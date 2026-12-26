package com.laymer.koowayy.authorization;

import com.laymer.koowayy.authentication.Viewer;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.DeferredCsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
class SessionController {
  record Csrf(String headerName, String token) {}

  @GetMapping("/csrf")
  Csrf csrf(HttpServletRequest request) {
    // Establish the pre-login session. Spring Security rotates its ID on authentication.
    request.getSession();
    // SPA headers carry the cookie value, not the masked HTML form token.
    var deferred = (DeferredCsrfToken) request.getAttribute(DeferredCsrfToken.class.getName());
    var token = deferred.get();
    return new Csrf(token.getHeaderName(), token.getToken());
  }

  @GetMapping("/me")
  Viewer currentUser(Authentication authentication) {
    return Viewer.from(authentication);
  }
}
