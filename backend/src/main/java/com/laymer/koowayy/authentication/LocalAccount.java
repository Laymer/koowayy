package com.laymer.koowayy.authentication;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.io.Serial;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;

final class LocalAccount extends User {
  @Serial private static final long serialVersionUID = 1L;
  private final UUID id;

  LocalAccount(UUID id, String username, String hash, boolean enabled, String role) {
    super(
        username,
        hash,
        enabled,
        true,
        true,
        true,
        List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    this.id = id;
  }

  UUID id() {
    return id;
  }

  @Override
  @JsonIgnore
  public String getPassword() {
    return super.getPassword();
  }
}
