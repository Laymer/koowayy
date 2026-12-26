package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import com.laymer.koowayy.asset.ModelQueries;
import com.laymer.koowayy.asset.TestModel;
import com.laymer.koowayy.scene.SceneBuilder;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.apache.catalina.Context;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.tomcat.TomcatWebServer;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

class KoowayyApplicationTest {
  // Official postgres:19 multi-platform manifest.
  static final String POSTGRES =
      "postgres@sha256:a3b48114862b375a73475637947e96ac529f8833eb805f85e9b3c7257e5f03e8";

  @TempDir Path models;

  @Test
  void startsAndMigratesPostgres19() throws Exception {
    String url = System.getenv("KOOWAYY_TEST_URL");
    if (url != null) {
      verifyStartup(
          url,
          Objects.requireNonNull(System.getenv("KOOWAYY_TEST_USER"), "Set KOOWAYY_TEST_USER"),
          System.getenv().getOrDefault("KOOWAYY_TEST_PASSWORD", ""));
      return;
    }
    try (var postgres = new PostgreSQLContainer(POSTGRES)) {
      postgres.start();
      verifyStartup(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }
  }

  private void verifyStartup(String url, String user, String password) throws Exception {
    byte[] modelContent = TestModel.install(models);
    String viewerPassword = UUID.randomUUID().toString();
    String firstAccount = null;
    String jointSnapshot = null;
    long firstRevision = 0;
    for (int startup = 0; startup < 2; startup++) {
      try (var initialization =
          SpringApplication.run(
              KoowayyApplication.class,
              "--spring.profiles.active=migrate",
              "--koowayy.seed.enabled=true",
              "--koowayy.fixture=joint",
              "--koowayy.models.directory=" + models,
              "--spring.main.web-application-type=none",
              "--spring.datasource.url=" + url,
              "--spring.datasource.username=" + user,
              "--spring.datasource.password=" + password,
              "--koowayy.viewer.password=" + viewerPassword,
              "--KOOWAYY_MIGRATION_USER=" + user,
              "--KOOWAYY_MIGRATION_PASSWORD=" + password)) {
        var flyway = initialization.getBean(Flyway.class);
        flyway.validate();
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        var jdbc = JdbcClient.create(flyway.getConfiguration().getDataSource());
        String snapshot =
            jdbc.sql("SELECT jsonb_agg(p ORDER BY id)::text FROM part_instance p")
                .query(String.class)
                .single();
        if (startup == 0) {
          jointSnapshot = snapshot;
        } else {
          assertThat(snapshot).isEqualTo(jointSnapshot);
        }
        long revision =
            jdbc.sql("SELECT scene_revision FROM plant WHERE code='KDH-001'")
                .query(Long.class)
                .single();
        if (startup == 0) firstRevision = revision;
        else {
          assertThat(revision).isEqualTo(firstRevision);
          TestModel.verifyRejectedReimports(jdbc, models);
          verifyProjectionRepair(flyway.getConfiguration().getDataSource(), jdbc, revision);
          verifyProjectionRollback(flyway.getConfiguration().getDataSource(), jdbc, revision);
        }
        String account =
            jdbc.sql(
                    """
                    SELECT u.id || ':' || u.password_hash
                    FROM app_user u JOIN user_role r ON r.user_id = u.id
                    WHERE u.username = 'viewer' AND r.role_name = 'VIEWER'
                    """)
                .query(String.class)
                .single();
        assertThat(account.contains(viewerPassword)).isFalse();
        if (startup == 0) {
          firstAccount = account;
        } else {
          assertThat(account.equals(firstAccount)).as("Preserve viewer ID and hash").isTrue();
        }
      }
    }

    try (var context =
            SpringApplication.run(
                KoowayyApplication.class,
                "--server.address=127.0.0.1",
                "--server.port=0",
                "--KOOWAYY_SESSION_TIMEOUT=2m",
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=" + user,
                "--spring.datasource.password=" + password);
        var http = HttpClient.newHttpClient()) {
      assertThat(context.getBeansOfType(Flyway.class)).isEmpty();
      var jdbc = context.getBean(JdbcClient.class);
      assertThat(jdbc.sql("SELECT server_major FROM bootstrap_probe").query(Integer.class).single())
          .isEqualTo(19);

      String port = context.getEnvironment().getRequiredProperty("local.server.port");
      URI root = URI.create("http://127.0.0.1:" + port);
      for (String suffix : new String[] {"", "/liveness", "/readiness"}) {
        var response = get(http, root.resolve("/actuator/health" + suffix));
        assertThat(response.statusCode()).isEqualTo(200);
        var health = context.getBean(ObjectMapper.class).readTree(response.body());
        assertThat(health.path("status").asString()).isEqualTo("UP");
        assertThat(health.propertyNames()).isSubsetOf("status", "groups");
      }
      for (String path :
          new String[] {
            "/",
            "/plants",
            "/plants/3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69",
            "/catalogue/item",
            "/catalogue",
            "/no-such-page"
          }) {
        var response = get(http, root.resolve(path));
        assertThat(response.statusCode()).as(path).isEqualTo(200);
        assertThat(response.body()).contains("<kw-root>");
      }
      verifyProgramFiles(http, root);
      for (String path :
          new String[] {
            "/main-test.js.br",
            "/plants/part.glb",
            "/catalogue/part.js",
            "/api",
            "/models/part.glb",
            "/actuator",
            "/actuator/env",
            "/part.glb"
          }) {
        var response = get(http, root.resolve(path));
        assertThat(response.statusCode()).as(path).isIn(401, 403);
        assertThat(response.body()).doesNotContain("<kw-root>");
      }
      var sessions =
          new SessionChecks(root.resolve("/api/v1/"), context.getBean(ObjectMapper.class));
      var server = (TomcatWebServer) ((WebServerApplicationContext) context).getWebServer();
      var app = (Context) server.getTomcat().getHost().findChild("");
      sessions.verifyIdleExpiry(http, viewerPassword, app.getManager());
      sessions.verify(
          http,
          viewerPassword,
          new ModelChecks(jdbc, context.getBean(ModelQueries.class), modelContent),
          new PublicationChecks(context.getBean(DataSource.class)));
    }
  }

  private void verifyProgramFiles(HttpClient http, URI root) throws Exception {
    // The page names the current files and is never stored. Each file can be kept for good.
    var page = get(http, root.resolve("/plants"));
    assertThat(page.headers().firstValue("Cache-Control").orElseThrow()).contains("no-store");
    var copies =
        Map.of("gzip, deflate, br, zstd", "br", "gzip, deflate", "gzip", "identity", "none");
    for (var copy : copies.entrySet()) {
      var request =
          HttpRequest.newBuilder(root.resolve("/main-test.js"))
              .timeout(Duration.ofSeconds(10))
              .header("Accept-Encoding", copy.getKey())
              .build();
      var response = http.send(request, HttpResponse.BodyHandlers.ofString());
      assertThat(response.statusCode()).isEqualTo(200);
      assertThat(response.headers().firstValue("Cache-Control"))
          .hasValue("max-age=31536000, public, immutable");
      assertThat(response.headers().firstValue("Content-Encoding").orElse("none"))
          .isEqualTo(copy.getValue());
      assertThat(response.body())
          .contains(copy.getValue().equals("none") ? "// frontend bundle" : copy.getValue());
    }
  }

  private void verifyProjectionRepair(DataSource source, JdbcClient jdbc, long revision) {
    var plant = jdbc.sql("SELECT id FROM plant WHERE code='KDH-001'").query(UUID.class).single();
    var members = jdbc.sql("SELECT count(*) FROM scene_chunk_member WHERE plant_id=?").param(plant);
    var current = jdbc.sql("SELECT scene_revision FROM plant WHERE id=?").param(plant);
    var builder = new SceneBuilder(jdbc);
    new TransactionTemplate(new JdbcTransactionManager(source))
        .executeWithoutResult(tx -> {
          int total = members.query(Integer.class).single();
          assertThat(jdbc.sql("DELETE FROM scene_manifest WHERE plant_id=?").param(plant).update())
              .isOne();
          assertThat(members.query(Integer.class).single()).isZero();
          jdbc.sql(
                  "DELETE FROM assembly_summary WHERE assembly_id IN (SELECT id FROM assembly WHERE plant_id=?)")
              .param(plant)
              .update();
          builder.rebuild(plant);
          assertThat(members.query(Integer.class).single()).isEqualTo(total);
          assertThat(current.query(Long.class).single()).isEqualTo(revision + 1);
          assertThat(
                  jdbc.sql("DELETE FROM scene_chunk_member WHERE plant_id=? AND sort_order=0")
                      .param(plant)
                      .update())
              .isPositive();
          builder.rebuild(plant);
          builder.rebuild(plant);
          assertThat(members.query(Integer.class).single()).isEqualTo(total);
          assertThat(current.query(Long.class).single()).isEqualTo(revision + 2);
          tx.setRollbackOnly();
        });
    assertThat(current.query(Long.class).single()).isEqualTo(revision);
  }

  private void verifyProjectionRollback(DataSource source, JdbcClient jdbc, long revision) {
    var plant = jdbc.sql("SELECT id FROM plant WHERE code='KDH-001'").query(UUID.class).single();
    var chunk = jdbc.sql("SELECT payload::text FROM scene_chunk WHERE plant_id=?").param(plant);
    String original = chunk.query(String.class).single();
    new TransactionTemplate(new JdbcTransactionManager(source))
        .executeWithoutResult(tx -> {
          jdbc.sql(
                  "UPDATE part_instance SET position_x=2 WHERE plant_id=? AND instance_code='J-101-B01'")
              .param(plant)
              .update();
          new SceneBuilder(jdbc).rebuild(plant);
          assertThat(
                  jdbc.sql("SELECT scene_revision FROM scene_manifest WHERE plant_id=?")
                      .param(plant)
                      .query(Long.class)
                      .single())
              .isEqualTo(revision + 1);
          assertThat(chunk.query(String.class).single()).isNotEqualTo(original);
          tx.setRollbackOnly();
        });
    assertThat(chunk.query(String.class).single()).isEqualTo(original);
  }

  private HttpResponse<String> get(HttpClient http, URI uri)
      throws IOException, InterruptedException {
    var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }
}
