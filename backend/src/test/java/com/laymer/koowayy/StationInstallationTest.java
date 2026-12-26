package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;
import org.springframework.boot.SpringApplication;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class StationInstallationTest {
  private static final Path MODELS = Path.of("../assets/approved").toAbsolutePath().normalize();
  private final String password = UUID.randomUUID().toString();

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void upgradesJointAndRestartsStationWithoutChangingInventoryOrRevision() throws Exception {
    assertThat(MODELS.resolve("closed-impeller-200.glb")).isRegularFile();
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var joint = install(db, "joint");
      assertThat(joint.parts()).hasSize(35).containsKey("J-101-B01");
      var station = install(db, "station");
      assertThat(station.plant()).isEqualTo(joint.plant());
      assertThat(station.revision()).isGreaterThan(joint.revision());
      assertThat(station.parts()).containsAllEntriesOf(joint.parts());
      assertThat(station.parts().size()).isBetween(10000, 25000);
      assertThat(station.assemblies())
          .containsAllEntriesOf(joint.assemblies())
          .containsKeys("P-301", "P-302", "P-303", "P-304", "HX-201", "HX-202", "HX-203", "MA-701");
      assertThat(install(db, "station")).isEqualTo(station);
      verifyNavigation(db, station);
    }
  }

  private record Inventory(
      UUID plant, long revision, Map<String, UUID> assemblies, Map<String, UUID> parts) {}

  private Inventory install(PostgreSQLContainer db, String fixture) {
    try (var context =
        SpringApplication.run(
            KoowayyApplication.class,
            "--spring.profiles.active=migrate",
            "--spring.main.web-application-type=none",
            "--koowayy.seed.enabled=true",
            "--koowayy.fixture=" + fixture,
            "--koowayy.models.directory=" + MODELS,
            "--koowayy.viewer.password=" + password,
            "--spring.datasource.url=" + db.getJdbcUrl(),
            "--spring.datasource.username=" + db.getUsername(),
            "--spring.datasource.password=" + db.getPassword(),
            "--KOOWAYY_MIGRATION_USER=" + db.getUsername(),
            "--KOOWAYY_MIGRATION_PASSWORD=" + db.getPassword())) {
      var jdbc =
          JdbcClient.create(context.getBean(Flyway.class).getConfiguration().getDataSource());
      UUID plant = jdbc.sql("SELECT id FROM plant WHERE code='KDH-001'").query(UUID.class).single();
      long revision =
          jdbc.sql("SELECT scene_revision FROM plant WHERE id=?")
              .param(plant)
              .query(Long.class)
              .single();
      var parts = ids(jdbc, "SELECT instance_code, id FROM part_instance");
      // A part may be published at several detail levels. Compare unique IDs in the current
      // revision.
      var published =
          jdbc.sql(
                  """
                  SELECT DISTINCT m.part_instance_id FROM scene_chunk_member m
                  JOIN scene_chunk c ON c.id=m.chunk_id
                  WHERE c.plant_id=? AND c.scene_revision=?
                  """)
              .params(plant, revision)
              .query(UUID.class)
              .set();
      assertThat(published).isEqualTo(java.util.Set.copyOf(parts.values()));
      return new Inventory(plant, revision, ids(jdbc, "SELECT code, id FROM assembly"), parts);
    }
  }

  private static Map<String, UUID> ids(JdbcClient jdbc, String query) {
    var result = new HashMap<String, UUID>();
    jdbc.sql(query)
        .query(rows -> {
          while (rows.next()) result.put(rows.getString(1), rows.getObject(2, UUID.class));
          return result;
        });
    return result;
  }

  private void verifyNavigation(PostgreSQLContainer db, Inventory inventory) throws Exception {
    try (var context =
            SpringApplication.run(
                KoowayyApplication.class,
                "--server.address=127.0.0.1",
                "--server.port=0",
                "--spring.datasource.url=" + db.getJdbcUrl(),
                "--spring.datasource.username=" + db.getUsername(),
                "--spring.datasource.password=" + db.getPassword());
        var browser = HttpClient.newBuilder().cookieHandler(new CookieManager()).build()) {
      var port = context.getEnvironment().getRequiredProperty("local.server.port");
      var api =
          new Viewer(
              URI.create("http://127.0.0.1:" + port + "/api/v1/"),
              browser,
              context.getBean(ObjectMapper.class));
      api.login(password);
      var jdbc = context.getBean(JdbcClient.class);
      assertThat(api.menu("materials")).isEqualTo(ids(jdbc, "SELECT code, id FROM material"));
      assertThat(api.menu("categories")).isEqualTo(ids(jdbc, "SELECT code, id FROM part_category"));
      String plant = "plants/" + inventory.plant();
      assertThat(api.get(plant).get("partCount").asInt()).isEqualTo(inventory.parts().size());
      var manifest = api.get(plant + "/scene");
      assertThat(manifest.get("sceneRevision").asLong()).isEqualTo(inventory.revision());
      var systems = new ArrayList<String>();
      for (var root : manifest.get("rootAssemblies")) {
        systems.add(root.get("code").asString());
        assertThat(root.get("descendantPartCount").asInt()).isPositive();
      }
      assertThat(systems)
          .containsExactlyInAnyOrder(
              "SYS-100", "SYS-200", "SYS-300", "SYS-400", "SYS-500", "SYS-600", "SYS-700");
      api.select(inventory, "J-101-B01", "SYS-700", "MA-701", "J-101");
      var pump = api.select(inventory, "P-301-PUMP-IMPELLER", "SYS-300", "P-301", "P-301-PUMP");
      var spare = api.select(inventory, "MA-701-IMPELLER", "SYS-700", "MA-701");
      assertThat(spare).isEqualTo(pump);
      var occurrences =
          api.get("catalogue/definitions/" + spare.get("id").asString() + "/instances");
      var impellers = new ArrayList<String>();
      for (var occurrence : occurrences.get("items"))
        impellers.add(occurrence.get("instanceCode").asString());
      assertThat(impellers)
          .contains(
              "MA-701-IMPELLER",
              "P-301-PUMP-IMPELLER",
              "P-302-PUMP-IMPELLER",
              "P-303-PUMP-IMPELLER",
              "P-304-PUMP-IMPELLER");
      var model = api.request(spare.at("/geometry/url").asString()).build();
      var response = browser.send(model, HttpResponse.BodyHandlers.ofByteArray());
      assertThat(response.statusCode()).isEqualTo(200);
      assertThat(response.body())
          .isEqualTo(Files.readAllBytes(MODELS.resolve("closed-impeller-200.glb")));
    }
  }

  private record Viewer(URI base, HttpClient browser, ObjectMapper json) {
    HttpRequest.Builder request(String path) {
      return HttpRequest.newBuilder(base.resolve(path)).timeout(Duration.ofSeconds(30));
    }

    void login(String password) throws Exception {
      var token = get("auth/csrf").get("token").asString();
      var login =
          request("auth/login")
              .header("X-XSRF-TOKEN", token)
              .header("Content-Type", "application/x-www-form-urlencoded")
              .POST(HttpRequest.BodyPublishers.ofString("username=viewer&password=" + password))
              .build();
      assertThat(browser.send(login, HttpResponse.BodyHandlers.discarding()).statusCode())
          .isEqualTo(200);
    }

    JsonNode get(String path) throws Exception {
      var response = browser.send(request(path).build(), HttpResponse.BodyHandlers.ofString());
      assertThat(response.statusCode()).as(path).isEqualTo(200);
      return json.readTree(response.body());
    }

    Map<String, UUID> menu(String path) throws Exception {
      var entries = new HashMap<String, UUID>();
      for (var item : get("catalogue/" + path)) {
        assertThat(
                entries.put(
                    item.get("code").asString(), UUID.fromString(item.get("id").asString())))
            .isNull();
      }
      return entries;
    }

    JsonNode select(Inventory inventory, String code, String... path) throws Exception {
      var id = inventory.parts().get(code);
      String endpoint = "plants/" + inventory.plant() + "/parts/" + id;
      var location = get(endpoint + "/location");
      assertThat(location.get("partId").asString()).isEqualTo(id.toString());
      var ancestors = new ArrayList<String>();
      for (var ancestor : location.get("assemblyPath")) {
        String tag = ancestor.get("code").asString();
        assertThat(ancestor.get("id").asString())
            .isEqualTo(inventory.assemblies().get(tag).toString());
        ancestors.add(tag);
      }
      assertThat(ancestors).containsExactly(path);
      var part = get(endpoint);
      assertThat(part.get("instanceCode").asString()).isEqualTo(code);
      return part.get("definition");
    }
  }
}
