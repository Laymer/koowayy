package com.laymer.koowayy.authentication;

import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;

/** The public account projection shared by successful login and current-user responses. */
public record Viewer(UUID id, String username, List<String> roles) {
  public static Viewer from(Authentication authentication) {
    var account = (LocalAccount) authentication.getPrincipal();
    return new Viewer(
        account.id(),
        account.getUsername(),
        account.getAuthorities().stream()
            .map(authority -> authority.getAuthority().substring("ROLE_".length()))
            .toList());
  }
}
