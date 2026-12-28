package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.bootstrap.station.NuclearStation;
import com.laymer.koowayy.bootstrap.station.RackFixture;
import com.laymer.koowayy.bootstrap.station.StationWriter;
import java.io.ByteArrayInputStream;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.UUID;
import java.util.zip.GZIPInputStream;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;
import org.springframework.boot.SpringApplication;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class StationInstallationTest {
  private static final Path MODELS = Path.of("../assets/approved").toAbsolutePath().normalize();
  private final String password = UUID.randomUUID().toString();

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void readersKeepTheOldPublicationUntilAllThreeScenesCommit() {
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var joint = install(db, "joint");
      var writer = new DriverManagerDataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword());
      var reader = new DriverManagerDataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword());
      var options = new java.util.Properties();
      options.setProperty("socketTimeout", "10");
      reader.setConnectionProperties(options);
      var jdbc = JdbcClient.create(writer);
      var other = JdbcClient.create(reader);
      var transaction = new TransactionTemplate(new JdbcTransactionManager(writer));
      transaction.executeWithoutResult(tx -> {
        jdbc.sql("LOCK TABLE plant IN SHARE ROW EXCLUSIVE MODE").update();
        StationWriter.installNetwork(jdbc);
        assertThat(jdbc.sql("SELECT count(*) FROM scene_manifest").query(Integer.class).single())
            .isEqualTo(3);
        // A separate connection must still read the complete previous revision.
        assertThat(inventories(other)).isEqualTo(joint);
        tx.setRollbackOnly();
      });
      assertThat(inventories(other)).isEqualTo(joint);
      var retry = install(db, "demo");
      assertThat(retry).containsOnlyKeys("KDH-001", "MNP-001", "HBC-001");
      assertThat(inventories(other)).isEqualTo(retry);
    }
  }

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void publishesBothPlantsUnderOneLockAndRejectsIncompatibleFixtureChanges() {
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var joint = install(db, "joint");
      var source = new DriverManagerDataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword());
      var transaction = new TransactionTemplate(new JdbcTransactionManager(source));
      var jdbc = JdbcClient.create(source);
      // Interrupt publication of the second site only after the first scene has been replaced.
      jdbc.sql(
              """
              CREATE FUNCTION interrupt_demo() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN
                IF (SELECT count(*) FROM scene_chunk_member) = 10937 AND
                  (SELECT code FROM plant WHERE id=NEW.plant_id) = 'MNP-001'
                THEN RAISE EXCEPTION 'interrupted second scene';
                END IF;
                RETURN NEW;
              END $$;
              CREATE TRIGGER interrupt BEFORE INSERT ON scene_manifest
              FOR EACH ROW EXECUTE FUNCTION interrupt_demo()
              """)
          .update();
      var failure =
          assertThrows(
              DataAccessException.class,
              () ->
                  transaction.executeWithoutResult(tx -> {
                    jdbc.sql("LOCK TABLE plant IN SHARE ROW EXCLUSIVE MODE").update();
                    StationWriter.installDemo(jdbc, true, NuclearStation.generate());
                  }));
      assertThat(failure.getMostSpecificCause()).hasMessageContaining("interrupted second scene");
      assertThat(inventories(jdbc)).isEqualTo(joint);
      assertThat(
              jdbc.sql("SELECT sum(total) FROM definition_occurrence_count")
                  .query(Long.class)
                  .single())
          .isEqualTo(35);
      jdbc.sql("DROP TRIGGER interrupt ON scene_manifest").update();
      jdbc.sql(
              "UPDATE assembly SET properties=jsonb_build_object('label','existing') WHERE code='J-101'")
          .update();
      var sample = RackFixture.generate();
      assertThatIllegalStateException()
          .isThrownBy(() -> StationWriter.installDemo(jdbc, true, sample))
          .withMessageContaining("transaction");
      transaction.executeWithoutResult(tx -> {
        jdbc.sql("LOCK TABLE plant IN SHARE ROW EXCLUSIVE MODE").update();
        StationWriter.installDemo(jdbc, true, sample);
      });
      assertThat(
              jdbc.sql(
                      """
                      SELECT p.code FROM plant p JOIN scene_manifest m ON p.id=m.plant_id
                      AND p.scene_revision=m.scene_revision
                      """)
                  .query(String.class)
                  .list())
          .containsExactlyInAnyOrder("KDH-001", "MNP-001");
      assertThat(
              jdbc.sql(
                      """
                      SELECT count(*) FROM (SELECT definition_id FROM part_instance
                      GROUP BY definition_id HAVING count(DISTINCT plant_id)=2) shared
                      """)
                  .query(Integer.class)
                  .single())
          .isPositive();
      assertThat(
              jdbc.sql("SELECT properties->>'label' FROM assembly WHERE code='J-101'")
                  .query(String.class)
                  .single())
          .isEqualTo("existing");
      for (Runnable incompatible :
          java.util.List.<Runnable>of(
              () -> StationWriter.install(jdbc),
              () -> StationWriter.installDemo(jdbc, false, sample),
              () -> StationWriter.installStress(jdbc, StationWriter.Hall.STRESS),
              () -> StationWriter.installStress(jdbc, StationWriter.Hall.MILLION))) {
        assertThatIllegalStateException()
            .isThrownBy(() -> transaction.executeWithoutResult(tx -> incompatible.run()))
            .withMessageContaining("incompatible fixtures");
      }
    }
  }

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void linkedDemoExtendsTheSameNuclearPlantWithModularGeneration() {
    Inventory nuclear;
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var standalone = install(db, "nuclear");
      assertThat(standalone).containsOnlyKeys("MNP-001");
      nuclear = standalone.get("MNP-001");
      assertThat(nuclear.partCount()).isEqualTo(181524);
      assertThat(nuclear.assemblies()).hasSize(11113);
    }
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var fresh = install(db, "demo");
      assertThat(fresh).containsOnlyKeys("KDH-001", "MNP-001", "HBC-001");
      var linked = fresh.get("MNP-001");
      assertThat(linked.plant()).isEqualTo(nuclear.plant());
      assertThat(linked.assemblies())
          .containsAllEntriesOf(nuclear.assemblies())
          .containsKeys("ANNEX", "SMR-01", "SMR-16")
          .hasSize(11130);
      assertThat(linked.parts()).containsAllEntriesOf(nuclear.parts());
      assertThat(linked.partCount()).isEqualTo(182933);
      var city = fresh.get("HBC-001");
      assertThat(city.partCount()).isEqualTo(75973);
      assertThat(city.assemblies()).hasSize(905);
      var heating = fresh.get("KDH-001");
      assertThat(heating.parts()).hasSize(10937);
      assertThat(heating.assemblies()).hasSize(563);
      assertThat(heating.plant()).isNotEqualTo(nuclear.plant());
    }
  }

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void upgradesJointAndRestartsStationWithoutChangingInventoryOrRevision() throws Exception {
    assertThat(MODELS.resolve("closed-impeller-200.glb")).isRegularFile();
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var joint = install(db, "joint").get("KDH-001");
      assertThat(joint.parts()).hasSize(35).containsKey("J-101-B01");
      var station = install(db, "station").get("KDH-001");
      assertThat(station.plant()).isEqualTo(joint.plant());
      assertThat(station.revision()).isGreaterThan(joint.revision());
      assertThat(station.parts()).containsAllEntriesOf(joint.parts());
      assertThat(station.parts().size()).isBetween(10000, 25000);
      assertThat(station.assemblies())
          .containsAllEntriesOf(joint.assemblies())
          .containsKeys("P-301", "P-302", "P-303", "P-304", "HX-201", "HX-202", "HX-203", "MA-701");
      assertThat(install(db, "station"))
          .containsOnlyKeys("KDH-001")
          .containsEntry("KDH-001", station);
      var demo = install(db, "demo");
      assertThat(demo)
          .containsOnlyKeys("KDH-001", "MNP-001", "HBC-001")
          .containsEntry("KDH-001", station);
      assertThat(install(db, "demo")).isEqualTo(demo);
      verifyNavigation(db, station, demo.get("MNP-001"), demo.get("HBC-001"));
    }
  }

  private record Inventory(
      UUID plant,
      long revision,
      Map<String, UUID> assemblies,
      Map<String, UUID> parts,
      int partCount,
      String identityDigest) {}

  private Map<String, Inventory> install(PostgreSQLContainer db, String fixture) {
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
      return inventories(jdbc);
    }
  }

  private static Map<String, Inventory> inventories(JdbcClient jdbc) {
    var sites = new HashMap<String, Inventory>();
    ids(jdbc, "SELECT code,id FROM plant")
        .forEach((code, plant) -> {
          long revision =
              jdbc.sql("SELECT scene_revision FROM plant WHERE id=?")
                  .param(plant)
                  .query(Long.class)
                  .single();
          // Keep the large campus in PostgreSQL. Only the interactive probes need Java lookups.
          var parts =
              ids(
                  jdbc,
                  """
                  SELECT instance_code, id FROM part_instance WHERE plant_id=?
                    AND (? OR instance_code LIKE '%NM-JOINT-B1' OR instance_code LIKE '%NMA-1001-IMPELLER'
                      OR instance_code='D09-B5-LAMP-1-1-BOLT')
                  """,
                  plant,
                  code.equals("KDH-001"));
          var assemblies = ids(jdbc, "SELECT code, id FROM assembly WHERE plant_id=?", plant);
          // The two same-plant foreign keys make published members a subset of the inventory.
          // Equal total and distinct counts therefore prove exactly-once membership.
          var inventory =
              jdbc.sql(
                      """
                      SELECT count(*) AS total,
                        encode(sha256(string_agg(uuid_send(id), ''::bytea ORDER BY instance_code)), 'hex') AS digest
                      FROM part_instance WHERE plant_id=?
                      """)
                  .param(plant)
                  .query((row, index) ->
                      new Inventory(
                          plant,
                          revision,
                          assemblies,
                          parts,
                          row.getInt("total"),
                          row.getString("digest")))
                  .single();
          assertThat(
                  jdbc.sql(
                          """
                          SELECT count(*)=? AND count(DISTINCT m.part_instance_id)=?
                          FROM scene_chunk_member m JOIN scene_chunk c ON c.id=m.chunk_id
                          WHERE c.plant_id=? AND c.scene_revision=?
                          """)
                      .params(inventory.partCount(), inventory.partCount(), plant, revision)
                      .query(Boolean.class)
                      .single())
              .isTrue();
          sites.put(code, inventory);
        });
    return sites;
  }

  private static Map<String, UUID> ids(JdbcClient jdbc, String query, Object... parameters) {
    var result = new HashMap<String, UUID>();
    jdbc.sql(query)
        .params(parameters)
        .query(rows -> {
          while (rows.next()) result.put(rows.getString(1), rows.getObject(2, UUID.class));
          return result;
        });
    return result;
  }

  private void verifyNavigation(
      PostgreSQLContainer db, Inventory inventory, Inventory nuclear, Inventory city)
      throws Exception {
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
      var tree = new ArrayList<String>();
      for (var root : api.get(plant + "/assemblies")) tree.add(root.get("code").asString());
      assertThat(tree).isEqualTo(systems);
      traverse(api, jdbc, inventory, manifest, "J-101-B01");
      var nuclearPath = "plants/" + nuclear.plant();
      var nuclearScene = api.get(nuclearPath + "/scene");
      assertThat(nuclearScene.get("rootAssemblies").size()).isEqualTo(11);
      var units = new HashSet<String>();
      for (var root : nuclearScene.get("rootAssemblies")) {
        String code = root.get("code").asString();
        if (code.equals("GRID")) {
          assertThat(root.get("descendantPartCount").asInt()).isEqualTo(2653);
          assertThat(root.at("/properties/energyFlow/reserveUnits").asInt()).isEqualTo(16);
          assertThat(root.at("/properties/energyFlow/reserveUnitMw").asInt()).isEqualTo(300);
          assertThat(root.at("/properties/energyFlow/reservePaths").size()).isEqualTo(16);
          assertThat(root.at("/properties/energyFlow/paths").size()).isEqualTo(10);
          assertThat(root.at("/properties/energyFlow/cityId").asString())
              .isEqualTo(city.plant().toString());
          assertThat(root.at("/properties/energyFlow/skyline").size()).isEqualTo(620);
        } else {
          assertThat(code).matches("UNIT-(0[1-9]|10)");
          assertThat(root.get("descendantPartCount").asInt()).isEqualTo(18028);
          assertThat(root.get("directChildCount").asInt()).isEqualTo(10);
          units.add(code);
        }
      }
      assertThat(units).hasSize(10);
      traverse(api, jdbc, nuclear, nuclearScene, "NM-JOINT-B1");
      api.select(nuclear, "NM-JOINT-B1", "UNIT-01", "NPP-1000", "NMA-1001", "NM-JOINT");
      api.select(
          nuclear, "U10-NM-JOINT-B1", "UNIT-10", "U10-NPP-1000", "U10-NMA-1001", "U10-NM-JOINT");
      String cityPath = "plants/" + city.plant();
      var cityScene = api.get(cityPath + "/scene");
      assertThat(cityScene.get("rootAssemblies").size()).isEqualTo(19);
      int demand = 0;
      for (var root : cityScene.get("rootAssemblies")) {
        var properties = root.get("properties");
        if (root.get("code").asString().equals("INTAKE")) {
          assertThat(properties.at("/cityGrid/plantId").asString())
              .isEqualTo(nuclear.plant().toString());
          assertThat(properties.at("/cityGrid/paths").size()).isEqualTo(18);
          assertThat(properties.at("/cityGrid/reserveUnits").asInt()).isEqualTo(16);
          assertThat(properties.at("/cityGrid/reserveUnitMw").asInt()).isEqualTo(300);
        } else {
          demand += properties.get("demandMw").asInt();
        }
      }
      assertThat(demand).isEqualTo(5708);
      String bolt = "D09-B5-LAMP-1-1-BOLT";
      traverse(api, jdbc, city, cityScene, bolt);
      api.select(city, bolt, "D09", "D09-B5");
      var foreignPart = nuclear.parts().get("NMA-1001-IMPELLER");
      var foreignChunk = nuclearScene.get("rootChunks").get(0).get("id").asString();
      for (String path :
          new String[] {
            plant + "/parts/" + foreignPart,
            nuclearPath + "/parts/" + city.parts().get(bolt),
            cityPath + "/parts/" + foreignPart,
            plant + "/parts/" + foreignPart + "/location",
            plant + "/scene/chunks/" + foreignChunk + "?revision=" + inventory.revision(),
            nuclearPath + "/assemblies/" + inventory.assemblies().get("SYS-100")
          }) {
        var response =
            browser.send(api.request(path).build(), HttpResponse.BodyHandlers.discarding());
        assertThat(response.statusCode()).as(path).isEqualTo(404);
      }
      api.select(inventory, "J-101-B01", "SYS-700", "MA-701", "J-101");
      var pump = api.select(inventory, "P-301-PUMP-IMPELLER", "SYS-300", "P-301", "P-301-PUMP");
      var spare = api.select(inventory, "MA-701-IMPELLER", "SYS-700", "MA-701");
      assertThat(spare).isEqualTo(pump);
      assertThat(api.select(nuclear, "NMA-1001-IMPELLER", "UNIT-01", "NPP-1000", "NMA-1001"))
          .isEqualTo(spare);
      var endpoint =
          "catalogue/definitions/" + spare.get("id").asString() + "/instances?size=100&page=";
      var impellers = new ArrayList<String>();
      var plantIds = new HashSet<UUID>();
      for (int page = 0; page < 3; page++) {
        var occurrences = api.get(endpoint + page);
        assertThat(occurrences.get("totalElements").asInt()).isEqualTo(255);
        for (var occurrence : occurrences.get("items")) {
          plantIds.add(UUID.fromString(occurrence.get("plantId").asString()));
          impellers.add(occurrence.get("instanceCode").asString());
        }
      }
      assertThat(plantIds).containsExactlyInAnyOrder(inventory.plant(), nuclear.plant());
      assertThat(impellers)
          .hasSize(255)
          .doesNotHaveDuplicates()
          .contains(
              "NMA-1001-IMPELLER",
              "U10-NMA-1001-IMPELLER",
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
      verifyInventory(api, jdbc, inventory);
    }
  }

  private static void verifyInventory(Viewer api, JdbcClient jdbc, Inventory inventory)
      throws Exception {
    // A prior revision with different totals must neither inflate counts nor repeat rows.
    assertThat(
            jdbc.sql(
                    """
                    INSERT INTO assembly_summary(assembly_id, scene_revision, direct_child_count,
                      descendant_assembly_count, descendant_part_count, world_matrix, bounds)
                    SELECT assembly_id, scene_revision - 1, 0, 0, 1, world_matrix, bounds
                    FROM assembly_summary WHERE scene_revision = ?
                    AND assembly_id IN (SELECT id FROM assembly WHERE plant_id=?)
                    """)
                .params(inventory.revision(), inventory.plant())
                .update())
        .isEqualTo(inventory.assemblies().size());
    String plant = "plants/" + inventory.plant();
    var details = api.get(plant);
    assertThat(api.get("plants").values()).hasSize(3).contains(details);
    assertThat(details.get("sceneRevision").asLong()).isEqualTo(inventory.revision());
    assertThat(details.get("partCount").asInt()).isEqualTo(inventory.parts().size());
    assertThat(details.get("assemblyCount").asInt()).isEqualTo(inventory.assemblies().size());

    String assemblies = plant + "/assemblies";
    var roots = api.get(assemblies);
    assertThat(roots.size()).isEqualTo(7);
    int parts = 0;
    for (var root : roots) {
      parts += root.get("descendantPartCount").asInt();
      var children = api.get(assemblies + "?parentId=" + root.get("id").asString());
      assertThat(children.size()).isEqualTo(root.get("directChildCount").asInt());
      for (var child : children)
        assertThat(child.get("parentAssemblyId")).isEqualTo(root.get("id"));
    }
    assertThat(parts).isEqualTo(inventory.parts().size());

    UUID joint = inventory.assemblies().get("J-101");
    var leaf = api.get(assemblies + "/" + joint);
    assertThat(leaf.get("directChildCount").asInt()).isZero();
    assertThat(leaf.get("descendantPartCount").asInt()).isEqualTo(35);
    assertThat(api.get(assemblies + "?parentId=" + joint).isEmpty()).isTrue();

    UUID other = UUID.randomUUID();
    jdbc.sql("INSERT INTO plant(id, code, name) VALUES (?, 'OTHER', 'Other')")
        .param(other)
        .update();
    for (String path :
        new String[] {
          assemblies + "?parentId=" + UUID.randomUUID(),
          "plants/" + UUID.randomUUID() + "/assemblies",
          "plants/" + other + "/assemblies?parentId=" + joint,
          "plants/" + other + "/assemblies/" + joint
        }) {
      var response =
          api.browser().send(api.request(path).build(), HttpResponse.BodyHandlers.discarding());
      assertThat(response.statusCode()).as(path).isEqualTo(404);
    }
  }

  private record Pending(UUID parent, JsonNode descriptor, JsonNode enclosingBounds) {}

  private record Member(String chunk, String assembly, String definition, JsonNode bounds) {}

  private static Map<String, Member> members(Viewer api, JdbcClient jdbc, UUID chunk) {
    var members = new HashMap<String, Member>();
    jdbc.sql(
            """
            SELECT i.id, m.chunk_id, i.parent_assembly_id, i.definition_id, m.bounds
            FROM scene_chunk_member m JOIN part_instance i ON i.id=m.part_instance_id
            WHERE m.chunk_id=?
            """)
        .param(chunk)
        .query(rs -> {
          while (rs.next()) {
            members.put(
                rs.getString(1),
                new Member(
                    rs.getString(2),
                    rs.getString(3),
                    rs.getString(4),
                    api.json().readTree(rs.getString(5))));
          }
          return members;
        });
    return members;
  }

  private static void traverse(
      Viewer api, JdbcClient jdbc, Inventory inventory, JsonNode manifest, String bolt)
      throws Exception {
    var parents =
        ids(
            jdbc,
            "SELECT id::text, parent_chunk_id FROM scene_chunk WHERE plant_id=?",
            inventory.plant());
    int total = 0;
    var queue = new ArrayDeque<Pending>();
    references(inventory, manifest, "rootAssemblies");
    if (inventory.parts().containsKey("J-101-B01"))
      assertThat(manifest.get("proxies").size()).isPositive();
    else assertThat(manifest.get("proxies").size()).isZero();
    for (var root : manifest.get("rootChunks")) {
      queue.add(new Pending(null, root, manifest.get("bounds")));
    }

    String prefix = "plants/" + inventory.plant() + "/scene/chunks/";
    String first = prefix + queue.getFirst().descriptor().get("id").asString();
    var stale = api.request(first + "?revision=" + (inventory.revision() + 1)).build();
    var conflict = api.browser().send(stale, HttpResponse.BodyHandlers.ofString());
    assertThat(conflict.statusCode()).isEqualTo(409);
    assertThat(api.json().readTree(conflict.body()).get("code").asString())
        .isEqualTo("SCENE_REVISION_CHANGED");

    boolean compressed = false;
    while (!queue.isEmpty()) {
      var pending = queue.removeFirst();
      var descriptor = pending.descriptor();
      String id = descriptor.get("id").asString();
      assertThat(parents).containsKey(id);
      assertThat(parents.remove(id)).as("Parent of %s", id).isEqualTo(pending.parent());
      var bounds = descriptor.get("bounds");
      encloses(pending.enclosingBounds(), bounds);
      int count = descriptor.get("instanceCount").asInt();
      assertThat(count).isBetween(0, 512);
      String path = prefix + id + "?revision=" + inventory.revision();
      var chunk = api.get(path);
      if (!compressed && count >= 100) {
        api.verifyGzip(path, chunk);
        compressed = true;
      }
      assertThat(chunk.get("chunk")).isEqualTo(descriptor);
      var assemblies = references(inventory, chunk, "assemblies");
      assertThat(assemblies).containsKey(descriptor.get("assemblyId").asString());
      var children = chunk.get("children");
      double error = descriptor.get("geometricErrorM").asDouble();
      assertThat(error).isFinite().isNotNegative();
      if (children.isEmpty()) assertThat(error).isZero();
      boolean fine = descriptor.get("level").asString().equals("L4");
      if (fine) {
        assertThat(pending.parent()).isNotNull();
        assertThat(children.size()).isZero();
        assertThat(chunk.get("proxies").size()).isZero();
      }
      for (var child : children) {
        queue.add(new Pending(UUID.fromString(id), child, bounds));
      }

      assertThat(chunk.get("instances").size()).isEqualTo(count);
      var members = members(api, jdbc, UUID.fromString(id));
      assertThat(members).hasSize(count);
      total += count;
      var used = new HashSet<String>();
      for (var part : chunk.get("instances")) {
        String partId = part.get("id").asString();
        var member = members.remove(partId);
        assertThat(member).as("Unique published member %s", partId).isNotNull();
        assertThat(member.chunk()).isEqualTo(id);
        assertThat(part.get("parentAssemblyId").asString()).isEqualTo(member.assembly());
        assertThat(part.get("definitionId").asString()).isEqualTo(member.definition());
        assertThat(assemblies).containsKey(member.assembly());
        encloses(bounds, member.bounds());
        encloses(assemblies.get(member.assembly()), member.bounds());
        used.add(member.definition());
        if (partId.equals(inventory.parts().get(bolt).toString())) assertThat(fine).isTrue();
      }
      assertThat(chunk.get("definitions").propertyNames())
          .containsExactlyInAnyOrderElementsOf(used);
      assertThat(members).isEmpty();
    }
    assertThat(parents).isEmpty();
    assertThat(total).isEqualTo(inventory.partCount());
    assertThat(compressed).isTrue();
  }

  private static Map<String, JsonNode> references(
      Inventory inventory, JsonNode payload, String field) {
    assertThat(payload.get("plantId").asString()).isEqualTo(inventory.plant().toString());
    assertThat(payload.get("sceneRevision").asLong()).isEqualTo(inventory.revision());
    var assemblies = new HashMap<String, JsonNode>();
    for (var node : payload.get(field)) {
      String id = node.get("id").asString();
      assertThat(inventory.assemblies().get(node.get("code").asString()))
          .isEqualTo(UUID.fromString(id));
      assertThat(assemblies.put(id, node.get("bounds"))).isNull();
    }
    var materials = new HashSet<String>();
    for (var material : payload.get("materials")) {
      assertThat(materials.add(material.get("id").asString())).isTrue();
    }
    var used = new HashSet<String>();
    for (var proxy : payload.get("proxies")) {
      String id = proxy.get("assemblyId").asString();
      assertThat(assemblies).containsKey(id);
      assertThat(proxy.get("bounds")).isEqualTo(assemblies.get(id));
      var descriptors =
          payload.has("rootChunks") ? payload.get("rootChunks") : payload.get("children");
      assertThat(descriptors.values())
          .anyMatch(child -> child.get("assemblyId").asString().equals(id));
      used.add(proxy.get("materialId").asString());
    }
    for (String id : payload.path("definitions").propertyNames()) {
      var definition = payload.get("definitions").get(id);
      assertThat(definition.get("id").asString()).isEqualTo(id);
      used.add(definition.get("materialId").asString());
    }
    assertThat(materials).isEqualTo(used);
    return assemblies;
  }

  private static void encloses(JsonNode outer, JsonNode inner) {
    for (String axis : new String[] {"x", "y", "z"}) {
      double min = inner.get("min").get(axis).asDouble();
      double max = inner.get("max").get(axis).asDouble();
      assertThat(min).isFinite().isGreaterThanOrEqualTo(outer.get("min").get(axis).asDouble());
      assertThat(max).isFinite().isBetween(min, outer.get("max").get(axis).asDouble());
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

    void verifyGzip(String path, JsonNode expected) throws Exception {
      var compressed = request(path).header("Accept-Encoding", "gzip").build();
      var response = browser.send(compressed, HttpResponse.BodyHandlers.ofByteArray());
      assertThat(response.statusCode()).isEqualTo(200);
      assertThat(response.headers().firstValue("Content-Encoding")).contains("gzip");
      try (var gzip = new GZIPInputStream(new ByteArrayInputStream(response.body()))) {
        assertThat(json.readTree(gzip)).isEqualTo(expected);
      }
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
