package com.laymer.koowayy.authorization;

import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@Profile("ha & !migrate")
final class SharedAttempts {
  private final JdbcTemplate database;

  SharedAttempts(@Qualifier("sessionPool") DataSource pool) {
    this.database = new JdbcTemplate(pool);
  }

  long reserve(String address, UUID token) {
    return database.queryForObject(
        "SELECT session_private.reserve_login(?,?)", Long.class, address, token);
  }

  void finish(UUID token, int status) {
    database.queryForObject(
        "SELECT session_private.finish_login(?,?)", Object.class, token, status);
  }
}
