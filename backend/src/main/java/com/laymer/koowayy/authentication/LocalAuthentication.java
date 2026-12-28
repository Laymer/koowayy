package com.laymer.koowayy.authentication;

import java.util.Locale;
import java.util.UUID;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;

@Configuration(proxyBeanMethods = false)
class LocalAuthentication {
  @Bean
  PasswordEncoder passwordEncoder() {
    return new Pbkdf2PasswordEncoder(
        "", 16, 600_000, Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256);
  }

  @Bean
  UserDetailsService localUsers(JdbcClient jdbc) {
    return username ->
        jdbc.sql(
                """
                SELECT u.id, u.username, u.password_hash, u.enabled, r.role_name,
                       (to_jsonb(u)->>'session_revision')::uuid AS session_revision
                FROM app_user u JOIN user_role r ON r.user_id = u.id
                WHERE u.username = ? AND r.role_name = 'VIEWER'
                """)
            .param(username.strip().toLowerCase(Locale.ROOT))
            .query((rs, row) ->
                new LocalAccount(
                    rs.getObject("id", UUID.class),
                    rs.getString("username"),
                    rs.getString("password_hash"),
                    rs.getBoolean("enabled"),
                    rs.getString("role_name"),
                    rs.getObject("session_revision", UUID.class)))
            .optional()
            .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
  }
}
