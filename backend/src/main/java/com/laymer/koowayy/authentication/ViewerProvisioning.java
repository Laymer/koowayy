package com.laymer.koowayy.authentication;

import org.flywaydb.core.Flyway;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
@Profile("migrate")
class ViewerProvisioning {
  @Bean
  ApplicationRunner provisionViewer(
      Flyway flyway, PasswordEncoder encoder, Environment environment) {
    return args -> {
      String password = environment.getProperty("koowayy.viewer.password", "");
      if (password.isEmpty()) {
        return;
      }
      if (password.isBlank() || password.codePointCount(0, password.length()) < 12) {
        throw new IllegalArgumentException(
            "Viewer password must be nonblank and at least 12 characters");
      }

      var source = flyway.getConfiguration().getDataSource();
      var jdbc = JdbcClient.create(source);
      new TransactionTemplate(new JdbcTransactionManager(source))
          .executeWithoutResult(status -> provision(jdbc, encoder, password));
    };
  }

  private void provision(JdbcClient jdbc, PasswordEncoder encoder, String password) {
    var existing =
        jdbc.sql("SELECT password_hash FROM app_user WHERE username = 'viewer' FOR UPDATE")
            .query(String.class)
            .optional();
    if (existing.isEmpty() || !encoder.matches(password, existing.get())) {
      // Preserve the UUID and enabled flag when rotating credentials.
      jdbc.sql(
              """
              INSERT INTO app_user (username, password_hash) VALUES ('viewer', ?)
              ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash
              """)
          .param(encoder.encode(password))
          .update();
    }
    jdbc.sql(
            """
            INSERT INTO user_role (user_id, role_name)
            SELECT id, 'VIEWER' FROM app_user WHERE username = 'viewer'
            ON CONFLICT DO NOTHING
            """)
        .update();
  }
}
