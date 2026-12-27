package com.laymer.koowayy;

import static com.laymer.koowayy.bootstrap.SeedIds.id;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.util.TestPropertyValues;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.postgresql.PostgreSQLContainer;

class StressInstallationTest {
  private static final String MILLION = "DN100 valve million-part fixture";

  @Test
  @DisabledIfEnvironmentVariable(named = "KOOWAYY_TEST_URL", matches = ".*")
  void rollsBackAnInterruptedTileAndIsolatesTheValveFixtures() throws Exception {
    try (var db = new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES)) {
      db.start();
      var flyway =
          Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword()).load();
      flyway.migrate();
      var jdbc = JdbcClient.create(flyway.getConfiguration().getDataSource());
      // Fail at the second root after the first tile reached PostgreSQL. Never
      // run a full million-part installation in the default unit test suite.
      jdbc.sql(
              """
              CREATE FUNCTION stop_after_tile() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN
                IF (SELECT count(*) FROM part_instance WHERE instance_code LIKE 'TILE-001-%') = 10000
                   AND (SELECT sum(total) FROM definition_occurrence_count) = 10000
                   AND (SELECT description FROM plant) = 'DN100 valve million-part fixture'
                   AND (SELECT position_x = -90 AND position_z = -90 FROM assembly WHERE code = 'TILE-001')
                THEN RAISE EXCEPTION 'first tile complete';
                END IF;
                RAISE EXCEPTION 'unexpected first tile';
              END $$;
              CREATE TRIGGER interrupt BEFORE INSERT ON assembly
              FOR EACH ROW WHEN (NEW.parent_assembly_id IS NULL AND NEW.code <> 'TILE-001')
              EXECUTE FUNCTION stop_after_tile()
              """)
          .update();
      var failure = assertThrows(DataAccessException.class, () -> seed(flyway, "stress-million"));
      assertThat(failure.getMostSpecificCause()).hasMessageContaining("first tile complete");
      for (var table :
          List.of(
              "plant",
              "assembly",
              "part_instance",
              "part_definition",
              "definition_occurrence_count",
              "scene_chunk"))
        assertThat(jdbc.sql("SELECT count(*) FROM " + table).query(Integer.class).single())
            .as(table)
            .isZero();

      var plant = id("plant", "KDH-001");
      jdbc.sql(
              "INSERT INTO plant (id,code,name,description) VALUES (?, 'KDH-001', 'Valve test hall', ?)")
          .params(plant, MILLION)
          .update();
      for (var fixture : List.of("joint", "station", "stress", "demo", "nuclear"))
        reject(flyway, fixture);
      for (var description :
          List.of(
              "DN100 joint fixture",
              "District heating transfer station",
              "DN100 valve stress fixture")) {
        jdbc.sql("UPDATE plant SET description=?").param(description).update();
        reject(flyway, "stress-million");
        assertThat(jdbc.sql("SELECT description FROM plant").query(String.class).single())
            .isEqualTo(description);
      }

      jdbc.sql("DROP TRIGGER interrupt ON assembly").update();
      seed(flyway, "stress");
      assertThat(jdbc.sql("SELECT scene_revision FROM plant").query(Long.class).single()).isOne();
      assertThat(jdbc.sql("SELECT count(*) FROM scene_chunk").query(Integer.class).single())
          .isEqualTo(510);
      assertThat(jdbc.sql("SELECT count(*) FROM scene_chunk_member").query(Integer.class).single())
          .isEqualTo(100_000);
      reject(flyway, "station");
      reject(flyway, "stress-million");
    }
  }

  private static void reject(Flyway flyway, String fixture) {
    var failure = assertThrows(IllegalStateException.class, () -> seed(flyway, fixture));
    assertThat(failure).hasMessageContaining("separate Compose project");
  }

  private static void seed(Flyway flyway, String fixture) throws Exception {
    try (var context = new AnnotationConfigApplicationContext()) {
      context.getEnvironment().setActiveProfiles("migrate");
      TestPropertyValues.of("koowayy.seed.enabled=true", "koowayy.fixture=" + fixture)
          .applyTo(context);
      context.registerBean(Flyway.class, () -> flyway);
      context.scan("com.laymer.koowayy.bootstrap");
      context.refresh();
      context
          .getBean("installSample", ApplicationRunner.class)
          .run(new DefaultApplicationArguments());
    }
  }
}
