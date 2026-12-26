package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Objects;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

class KoowayyApplicationTest {
  // Official postgres:19 multi-platform manifest.
  private static final String POSTGRES =
      "postgres@sha256:a3b48114862b375a73475637947e96ac529f8833eb805f85e9b3c7257e5f03e8";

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
    try (var context =
            SpringApplication.run(
                KoowayyApplication.class,
                "--spring.profiles.active=migrate",
                "--server.address=127.0.0.1",
                "--server.port=0",
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=" + user,
                "--spring.datasource.password=" + password,
                "--spring.flyway.url=" + url,
                "--spring.flyway.user=" + user,
                "--spring.flyway.password=" + password);
        var http = HttpClient.newHttpClient()) {
      var jdbc = context.getBean(JdbcClient.class);
      assertThat(jdbc.sql("SELECT server_major FROM bootstrap_probe").query(Integer.class).single())
          .isEqualTo(19);
      var flyway = context.getBean(Flyway.class);
      flyway.validate();
      assertThat(flyway.migrate().migrationsExecuted).isZero();

      String port = context.getEnvironment().getRequiredProperty("local.server.port");
      URI root = URI.create("http://127.0.0.1:" + port);
      for (String suffix : new String[] {"", "/liveness", "/readiness"}) {
        var response = get(http, root.resolve("/actuator/health" + suffix));
        assertThat(response.statusCode()).isEqualTo(200);
        var health = context.getBean(ObjectMapper.class).readTree(response.body());
        assertThat(health.path("status").asString()).isEqualTo("UP");
        assertThat(health.propertyNames()).isSubsetOf("status", "groups");
      }
      assertThat(get(http, root.resolve("/api/v1/plants")).statusCode()).isIn(401, 403);
    }
  }

  private HttpResponse<String> get(HttpClient http, URI uri)
      throws IOException, InterruptedException {
    var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).build();
    return http.send(request, HttpResponse.BodyHandlers.ofString());
  }
}
