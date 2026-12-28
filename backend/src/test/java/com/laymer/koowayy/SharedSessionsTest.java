package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.scene.SceneBuilder;
import com.zaxxer.hikari.HikariDataSource;
import java.math.BigDecimal;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@DisabledIfEnvironmentVariable(
    named = "KOOWAYY_TEST_URL",
    matches = ".*",
    disabledReason = "Role setup requires an isolated disposable cluster")
class SharedSessionsTest {
  private final String secret = UUID.randomUUID().toString();
  private final String password = UUID.randomUUID().toString();
  private final CookieManager cookies = new CookieManager();

  @Test
  void sharesSessionsRevocationAndThrottlingAcrossReplicas() throws Exception {
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      String url = db.getJdbcUrl();
      try (var admin = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
          var sql = admin.createStatement()) {
        for (String user : new String[] {"runtime", "session_runtime", "migrator"})
          sql.execute("CREATE ROLE " + user + " LOGIN PASSWORD '" + secret + "'");
        sql.execute("REVOKE ALL ON DATABASE " + db.getDatabaseName() + " FROM PUBLIC");
        sql.execute(
            "GRANT CONNECT ON DATABASE "
                + db.getDatabaseName()
                + " TO migrator,runtime,session_runtime");
        sql.execute(
            """
            REVOKE ALL ON SCHEMA public FROM PUBLIC;
            GRANT CREATE,USAGE ON SCHEMA public TO migrator;
            GRANT USAGE ON SCHEMA public TO runtime;
            CREATE SCHEMA session_private AUTHORIZATION migrator;
            CREATE TABLE session_private.replication (ready boolean NOT NULL);
            INSERT INTO session_private.replication VALUES (true);
            CREATE FUNCTION session_private.quorum_ready() RETURNS boolean LANGUAGE sql
              SECURITY DEFINER SET search_path=pg_catalog AS
              $$ SELECT ready FROM session_private.replication $$;
            REVOKE ALL ON FUNCTION session_private.quorum_ready() FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION session_private.quorum_ready() TO session_runtime
            """);
        try (var migration =
            SpringApplication.run(
                KoowayyApplication.class,
                "--spring.profiles.active=migrate,ha",
                "--spring.main.web-application-type=none",
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=migrator",
                "--spring.datasource.password=" + secret,
                "--koowayy.viewer.password=" + password,
                "--KOOWAYY_MIGRATION_USER=migrator",
                "--KOOWAYY_MIGRATION_PASSWORD=" + secret,
                "--koowayy.seed.enabled=true",
                "--koowayy.fixture=joint")) {
          var flyway = migration.getBean(Flyway.class);
          flyway.validate();
          assertThat(flyway.migrate().migrationsExecuted).isZero();
        }
        forbidden(url, "runtime", "SELECT * FROM session_private.spring_session");
        forbidden(url, "runtime", "UPDATE app_user SET enabled=false");
        forbidden(url, "session_runtime", "SELECT * FROM public.app_user");
        forbidden(url, "session_runtime", "SELECT * FROM public.plant");
        forbidden(url, "session_runtime", "DELETE FROM session_private.login_attempt");
        forbidden(url, "session_runtime", "CREATE TABLE session_private.other (id uuid)");

        verifyReservationCap(url);
        try (var first = start(url);
            var second = start(url);
            var client = HttpClient.newBuilder().cookieHandler(cookies).build()) {
          URI a = base(first);
          URI b = base(second);
          var csrf = get(client, a, "auth/csrf", 200);
          assertThat(csrf.headers().allValues("Set-Cookie"))
              .anySatisfy(c -> assertThat(c).contains("JSESSIONID=", "HttpOnly", "SameSite=Lax"));
          String old = cookie("JSESSIONID");
          post(client, b, "login", password, "invalid", 403);
          login(client, b, password, 200);
          String after = cookie("JSESSIONID");
          assertThat(old.equals(after)).as("Rotate at login").isFalse();
          unauthorized(a, old);
          get(client, a, "auth/me", 200);
          get(client, b, "plants", 200);
          try (var result =
              sql.executeQuery(
                  """
                  SELECT max_inactive_interval,octet_length(attribute_bytes)
                  FROM session_private.spring_session s JOIN session_private.spring_session_attributes a
                  ON a.session_primary_id=s.primary_id WHERE s.principal_name='viewer'
                  """)) {
            assertThat(result.next()).isTrue();
            assertThat(result.getInt(1)).isEqualTo(120);
            assertThat(result.getInt(2)).isEqualTo(36);
            assertThat(result.next()).isFalse();
          }

          checkProbabilities(url, client, a, b);
          testSaturation(first, "sessionPool", client, a);
          testSaturation(second, "dataSource", client, b);
          sql.execute("UPDATE session_private.replication SET ready=false");
          var down = get(client, a, "plants", 503);
          assertThat(down.headers().firstValue("Retry-After")).contains("1");
          assertThat(down.body()).contains("SERVICE_UNAVAILABLE");
          get(client, a, "/actuator/health/readiness", 503);
          get(client, b, "/actuator/health/liveness", 200);
          sql.execute("UPDATE session_private.replication SET ready=true");
          get(client, a, "/actuator/health/readiness", 200);
          get(client, b, "auth/me", 200);
          try {
            admin.setAutoCommit(false);
            sql.execute("LOCK TABLE session_private.spring_session IN ACCESS EXCLUSIVE MODE");
            get(client, b, "auth/me", 503);
          } finally {
            admin.rollback();
            admin.setAutoCommit(true);
          }
          get(client, b, "auth/me", 200);
          get(client, b, "auth/csrf", 200);
          Runnable lateSave = delayedSave(second.getBean(JdbcIndexedSessionRepository.class), sql);
          post(client, a, "logout", "", cookie("XSRF-TOKEN"), 204);
          lateSave.run();
          unauthorized(b, after);

          for (int attempt = 0; attempt < 5; attempt++)
            login(client, attempt % 2 == 0 ? a : b, "wrong", 401);
          login(client, b, password, 429);
          sql.execute("UPDATE session_private.login_attempt SET expires=now()-interval '1 minute'");
          login(client, a, password, 200);
          get(client, b, "auth/me", 200);
          sql.execute("UPDATE app_user SET enabled=false; UPDATE app_user SET enabled=true");
          get(client, a, "auth/me", 401);
          login(client, a, password, 200);
          sql.execute(
              "DELETE FROM user_role; INSERT INTO user_role(user_id,role_name) SELECT id,'VIEWER' FROM app_user");
          get(client, b, "auth/me", 401);
          login(client, b, password, 200);
          sql.execute("UPDATE app_user SET password_hash=password_hash");
          get(client, a, "auth/me", 401);
          login(client, a, password, 200);
          sql.execute("UPDATE session_private.spring_session SET last_access_time=0,expiry_time=0");
          get(client, b, "auth/me", 401);
          login(client, b, password, 200);
          first.stop();
          get(client, b, "auth/me", 200);
          sql.execute("TRUNCATE session_private.spring_session CASCADE");
          get(client, b, "auth/me", 401);
        }
      }
    }
  }

  private void checkProbabilities(String url, HttpClient client, URI a, URI b) throws Exception {
    var source = new DriverManagerDataSource(url, "migrator", secret);
    var jdbc = JdbcClient.create(source);
    var plant = jdbc.sql("SELECT id FROM plant").query(UUID.class).single();
    var bolt =
        jdbc.sql("SELECT id FROM part_definition WHERE code='HB-M16'").query(UUID.class).single();
    new TransactionTemplate(new JdbcTransactionManager(source))
        .executeWithoutResult(tx -> {
          jdbc.sql(
                  """
                  UPDATE part_definition SET default_failure_percent=0.123456789, default_failure_period='MONTH'
                    WHERE code='HB-M16'
                  """)
              .update();
          jdbc.sql(
                  """
                  UPDATE part_instance SET failure_period_override='DAY',
                    failure_percent_override=CASE instance_code WHEN 'J-101-B03' THEN 100
                       WHEN 'J-101-B04' THEN 0.000000001 ELSE 99.999999999 END
                  WHERE instance_code IN ('J-101-B03','J-101-B04','J-101-B05')
                  """)
              .update();
          new SceneBuilder(jdbc).rebuild(plant);
        });

    // An independent SQL projection supplies the decimal oracle for all three HTTP views.
    record Expected(String id, BigDecimal percent, String period, String source) {}
    var expected =
        jdbc.sql(
                """
                SELECT i.id,coalesce(i.failure_percent_override,d.default_failure_percent) AS percent,
                  coalesce(i.failure_period_override,d.default_failure_period) AS period,
                  CASE WHEN i.failure_percent_override IS NULL THEN 'DEFINITION_DEFAULT'
                       ELSE 'INSTANCE_OVERRIDE' END AS source
                  FROM part_instance i JOIN part_definition d ON d.id=i.definition_id WHERE d.id=?
                """)
            .param(bolt)
            .query((r, i) ->
                new Expected(
                    r.getString("id"),
                    r.getBigDecimal("percent"),
                    r.getString("period"),
                    r.getString("source")))
            .list();
    assertThat(expected).hasSize(8);
    assertThat(expected)
        .extracting(e -> e.percent().stripTrailingZeros().toPlainString())
        .contains("0", "0.35", "100", "0.000000001", "99.999999999", "0.123456789");
    var json =
        JsonMapper.builder().enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS).build();
    var catalogue = new SceneChecks(a, json, client);
    var scene = new SceneChecks(b, json, client);
    String path = "plants/" + plant;
    var manifest = scene.get(path + "/scene", 200);
    var chunk =
        scene.get(
            path
                + "/scene/chunks/"
                + manifest.at("/rootChunks/0/id").asString()
                + "?revision="
                + manifest.get("sceneRevision").asLong(),
            200);
    var published = new HashMap<String, JsonNode>();
    var occurrences = new HashMap<String, JsonNode>();
    for (var item : chunk.get("instances")) published.put(item.get("id").asString(), item);
    for (var item : catalogue.get("catalogue/definitions/" + bolt + "/instances", 200).get("items"))
      occurrences.put(item.get("id").asString(), item);
    for (var row : expected) {
      for (var item :
          new JsonNode[] {
            published.get(row.id()),
            occurrences.get(row.id()),
            scene.get(path + "/parts/" + row.id(), 200)
          }) {
        var value = item.get("failureProbability");
        assertThat(value.get("percent").decimalValue()).isEqualByComparingTo(row.percent());
        assertThat(value.get("period").asString()).isEqualTo(row.period());
        assertThat(value.get("source").asString()).isEqualTo(row.source());
      }
    }
  }

  private void verifyReservationCap(String url) throws Exception {
    // All reservations remain in flight until every connection has attempted to claim a slot.
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var pending = new ArrayList<Future<Long>>();
      for (int i = 0; i < 10; i++)
        pending.add(
            executor.submit(() -> {
              try (var db = DriverManager.getConnection(url, "session_runtime", secret);
                  var sql = db.createStatement();
                  var rows =
                      sql.executeQuery(
                          "SELECT session_private.reserve_login('parallel',gen_random_uuid())")) {
                assertThat(rows.next()).isTrue();
                return rows.getLong(1);
              }
            }));
      var results = new ArrayList<Long>();
      for (var future : pending) results.add(future.get());
      assertThat(results).containsExactlyInAnyOrder(0L, 0L, 0L, 0L, 0L, 1L, 1L, 1L, 1L, 1L);
    }
  }

  private static void testSaturation(
      ConfigurableApplicationContext app, String name, HttpClient client, URI base)
      throws Exception {
    var pool = app.getBean(name, HikariDataSource.class);
    var leases = new ArrayList<Connection>();
    try {
      for (int i = 0; i < pool.getMaximumPoolSize(); i++) leases.add(pool.getConnection());
      try (var probe = HttpClient.newHttpClient()) {
        get(probe, base, "/actuator/health/readiness", 503);
        get(probe, base, "/actuator/health/liveness", 200);
      }
      var failure = get(client, base, "auth/me", 503);
      assertThat(failure.body()).contains("SERVICE_UNAVAILABLE");
    } finally {
      for (var lease : leases) lease.close();
    }
    get(client, base, "auth/me", 200);
  }

  private static <S extends Session> Runnable delayedSave(
      SessionRepository<S> repository, Statement sql) throws SQLException {
    try (var result =
        sql.executeQuery(
            "SELECT session_id FROM session_private.spring_session WHERE principal_name='viewer'")) {
      assertThat(result.next()).isTrue();
      S stale = repository.findById(result.getString(1));
      stale.setLastAccessedTime(Instant.now());
      return () -> repository.save(stale);
    }
  }

  private void forbidden(String url, String user, String query) throws SQLException {
    try (var db = DriverManager.getConnection(url, user, secret);
        var sql = db.createStatement()) {
      assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState())
          .isEqualTo("42501");
    }
  }

  private ConfigurableApplicationContext start(String url) {
    return SpringApplication.run(
        KoowayyApplication.class,
        "--spring.profiles.active=ha",
        "--server.port=0",
        "--spring.datasource.url=" + url,
        "--spring.datasource.username=runtime",
        "--spring.datasource.password=" + secret,
        "--koowayy.session.password=" + secret,
        "--KOOWAYY_SESSION_TIMEOUT=2m");
  }

  private static URI base(ConfigurableApplicationContext context) {
    return URI.create(
        "http://127.0.0.1:"
            + context.getEnvironment().getRequiredProperty("local.server.port")
            + "/api/v1/");
  }

  private static HttpResponse<String> send(
      HttpClient client, HttpRequest.Builder request, int status) throws Exception {
    var response =
        client.send(
            request.timeout(Duration.ofSeconds(8)).build(), HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode()).as("%s", response.uri()).isEqualTo(status);
    return response;
  }

  private static HttpResponse<String> get(HttpClient client, URI base, String path, int status)
      throws Exception {
    return send(client, HttpRequest.newBuilder(base.resolve(path)), status);
  }

  private static void unauthorized(URI base, String id) throws Exception {
    try (var guest = HttpClient.newHttpClient()) {
      send(
          guest,
          HttpRequest.newBuilder(base.resolve("auth/me")).header("Cookie", "JSESSIONID=" + id),
          401);
    }
  }

  private void login(HttpClient client, URI base, String credential, int status) throws Exception {
    get(client, base, "auth/csrf", 200);
    post(client, base, "login", credential, cookie("XSRF-TOKEN"), status);
  }

  private void post(
      HttpClient client, URI base, String operation, String credential, String token, int status)
      throws Exception {
    send(
        client,
        HttpRequest.newBuilder(base.resolve("auth/" + operation))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("X-XSRF-TOKEN", token)
            .POST(HttpRequest.BodyPublishers.ofString("username=viewer&password=" + credential)),
        status);
  }

  private String cookie(String name) {
    return cookies.getCookieStore().getCookies().stream()
        .filter(c -> c.getName().equals(name))
        .findFirst()
        .orElseThrow()
        .getValue();
  }
}
