package com.laymer.koowayy.authentication;

import com.zaxxer.hikari.HikariDataSource;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.convert.support.GenericConversionService;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.session.config.annotation.web.http.EnableSpringHttpSession;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.session.web.http.DefaultCookieSerializer;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;

/** The normal engineering pool has no access to the private session schema, and vice versa. */
@Configuration(proxyBeanMethods = false)
@Profile("ha & !migrate")
@EnableSpringHttpSession
class SharedSessions {
  @Bean(defaultCandidate = false, destroyMethod = "close")
  HikariDataSource sessionPool(
      @Value("${spring.datasource.url}") String url,
      @Value("${koowayy.session.password}") String password) {
    var pool = new HikariDataSource();
    pool.setPoolName("sessions");
    pool.setJdbcUrl(url);
    pool.setUsername("session_runtime");
    pool.setPassword(password);
    pool.setMaximumPoolSize(6);
    pool.setMinimumIdle(1);
    pool.setInitializationFailTimeout(-1);
    pool.setConnectionTimeout(1500);
    pool.setValidationTimeout(750);
    pool.addDataSourceProperty("connectTimeout", "2");
    pool.addDataSourceProperty("socketTimeout", "4");
    pool.addDataSourceProperty("targetServerType", "primary");
    pool.addDataSourceProperty("options", "-c statement_timeout=3000 -c lock_timeout=1000");
    return pool;
  }

  @Bean
  DefaultCookieSerializer sessionCookie() {
    var cookie = new DefaultCookieSerializer();
    cookie.setCookieName("JSESSIONID");
    cookie.setCookiePath("/");
    cookie.setUseHttpOnlyCookie(true);
    cookie.setSameSite("Lax");
    return cookie;
  }

  @Bean
  HealthIndicator sessionQuorum(@Qualifier("sessionPool") HikariDataSource pool) {
    var query = new JdbcTemplate(pool);
    return () -> {
      try {
        return query.queryForObject("SELECT session_private.quorum_ready()", Boolean.class)
            ? Health.up().build()
            : Health.down().build();
      } catch (DataAccessException | TransactionException unavailable) {
        return Health.down().build();
      }
    };
  }

  @Bean
  JdbcIndexedSessionRepository sessionRepository(
      @Qualifier("sessionPool") HikariDataSource pool,
      @Value("${server.servlet.session.timeout}") Duration timeout,
      JdbcClient runtime) {
    var sessions =
        new JdbcIndexedSessionRepository(
            new JdbcTemplate(pool), new TransactionTemplate(new JdbcTransactionManager(pool)));
    sessions.setTableName("session_private.spring_session");
    sessions.setDefaultMaxInactiveInterval(timeout);
    // Persist only the immutable account revision. No Java object deserialization,
    // password hashes, browser headers or serialized authorities in the session.
    var codec = new GenericConversionService();
    codec.addConverter(
        Object.class,
        byte[].class,
        attribute -> {
          var principal =
              (LocalAccount) ((SecurityContext) attribute).getAuthentication().getPrincipal();
          return principal.revision.toString().getBytes(StandardCharsets.US_ASCII);
        });
    codec.addConverter(
        byte[].class,
        Object.class,
        bytes -> {
          var revision = UUID.fromString(new String(bytes, StandardCharsets.US_ASCII));
          return runtime
              .sql(
                  """
                  SELECT u.id, u.username, r.role_name
                    FROM app_user u JOIN user_role r ON r.user_id = u.id
                   WHERE u.session_revision = ? AND u.enabled AND r.role_name = 'VIEWER'
                  """)
              .param(revision)
              .query((row, i) ->
                  new LocalAccount(
                      row.getObject("id", UUID.class),
                      row.getString("username"),
                      "",
                      true,
                      row.getString("role_name"),
                      revision))
              .optional()
              .map(account ->
                  new SecurityContextImpl(
                      UsernamePasswordAuthenticationToken.authenticated(
                          account, null, account.getAuthorities())))
              .orElseGet(SecurityContextImpl::new);
        });
    sessions.setConversionService(codec);
    return sessions;
  }
}
