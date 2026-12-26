package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable;
import org.testcontainers.postgresql.PostgreSQLContainer;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@DisabledIfEnvironmentVariable(
    named = "KOOWAYY_TEST_URL",
    matches = ".*",
    disabledReason = "Role setup requires an isolated disposable cluster")
class DomainMigrationTest {
  private final PostgreSQLContainer postgres =
      new PostgreSQLContainer(KoowayyApplicationTest.POSTGRES);
  private final String secret = UUID.randomUUID().toString();

  @BeforeAll
  void initialize() throws SQLException {
    postgres.start();
    try (var admin =
            DriverManager.getConnection(
                postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        var sql = admin.createStatement()) {
      sql.execute("CREATE ROLE migrator LOGIN PASSWORD '" + secret + "'");
      sql.execute("CREATE ROLE runtime LOGIN PASSWORD '" + secret + "'");
      sql.execute("REVOKE ALL ON SCHEMA public FROM PUBLIC");
      sql.execute("GRANT CREATE, USAGE ON SCHEMA public TO migrator");
      sql.execute("GRANT USAGE ON SCHEMA public TO runtime");
    }
    var flyway = Flyway.configure().dataSource(postgres.getJdbcUrl(), "migrator", secret).load();
    flyway.migrate();
    try (var connection = flyway.getConfiguration().getDataSource().getConnection();
        var sql = connection.createStatement()) {
      sql.execute(
          """
          INSERT INTO plant (id, code, name) VALUES
            (gen_random_uuid(), 'A', 'North'), (gen_random_uuid(), 'B', 'South');
          INSERT INTO assembly (id, plant_id, code, name, assembly_type)
            SELECT gen_random_uuid(), id, code, name, 'SYSTEM' FROM plant;
          INSERT INTO assembly (id, plant_id, parent_assembly_id, code, name, assembly_type)
            SELECT gen_random_uuid(), plant_id, id, 'P', 'Pump', 'EQUIPMENT'
            FROM assembly WHERE code = 'A';
          INSERT INTO assembly (id, plant_id, parent_assembly_id, code, name, assembly_type)
            SELECT gen_random_uuid(), plant_id, id, 'J', 'Joint', 'CONNECTION'
            FROM assembly WHERE code = 'P';
          INSERT INTO part_category (id, code, name)
            VALUES (gen_random_uuid(), 'BOLT', 'Bolt');
          INSERT INTO material (id, code, name, base_colour, metalness, roughness)
            VALUES (gen_random_uuid(), 'SS', 'Steel', '#A0A0A0', 0.9, 0.4);
          INSERT INTO geometry_generator (name, version) VALUES ('hex-bolt', 1);
          INSERT INTO part_definition (
            id, code, name, category_id, material_id, length_mm, width_mm, height_mm, weight_kg,
            geometry_type, geometry_generator, geometry_version, geometry_parameters,
            default_failure_percent, default_failure_period)
            SELECT gen_random_uuid(), 'M16', 'M16 bolt', c.id, m.id, 80, 24, 24, 0.16,
                   'GENERATED', 'hex-bolt', 1, '{"diameterMm":16}', 0.2, 'YEAR'
            FROM part_category c CROSS JOIN material m;
          INSERT INTO part_instance (id, plant_id, parent_assembly_id, definition_id, instance_code)
            SELECT gen_random_uuid(), a.plant_id, a.id, d.id, 'BOLT-1'
            FROM assembly a CROSS JOIN part_definition d WHERE a.code IN ('J', 'B');
          """);
    }
    flyway.validate();
    assertThat(flyway.migrate().migrationsExecuted).isZero();
  }

  @AfterAll
  void stopDatabase() {
    postgres.stop();
  }

  @Test
  void enforcesPlantBoundariesAndAcyclicParents() throws SQLException {
    try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), "migrator", secret);
        var sql = connection.createStatement()) {
      rejected(
          sql,
          "23503",
          "UPDATE assembly SET parent_assembly_id = (SELECT id FROM assembly WHERE code = 'B') WHERE code = 'J'");
      rejected(
          sql,
          "23503",
          "UPDATE part_instance SET parent_assembly_id = (SELECT id FROM assembly WHERE code = 'B') WHERE parent_assembly_id = (SELECT id FROM assembly WHERE code = 'J')");
      rejected(sql, "23514", "UPDATE assembly SET parent_assembly_id = id WHERE code = 'J'");
      rejected(
          sql,
          "23514",
          "UPDATE assembly SET parent_assembly_id = (SELECT id FROM assembly WHERE code = 'J') WHERE code = 'A'");
      rejected(
          sql,
          "23514",
          """
          INSERT INTO assembly (id, plant_id, parent_assembly_id, code, name, assembly_type)
          SELECT x.id, p.id, x.parent, x.code, 'Loop', 'SYSTEM'
          FROM plant p CROSS JOIN (SELECT gen_random_uuid() AS a, gen_random_uuid() AS b) ids
          CROSS JOIN LATERAL (VALUES (ids.a, ids.b, 'C'), (ids.b, ids.a, 'D')) x(id, parent, code)
          WHERE p.code = 'A'
          """);
      rejected(sql, "23514", "UPDATE assembly SET rotation_x = 'Infinity'");
      rejected(sql, "23514", "UPDATE part_instance SET position_y = 'NaN'");
      rejected(sql, "23001", "DELETE FROM part_definition");
      rejected(sql, "23001", "DELETE FROM assembly WHERE code = 'J'");
    }
  }

  @Test
  void enforcesPairedProbabilityOverridesIncludingZero() throws SQLException {
    try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), "migrator", secret);
        var sql = connection.createStatement()) {
      rejected(sql, "23514", "UPDATE part_definition SET default_failure_percent = -0.01");
      rejected(sql, "23514", "UPDATE part_definition SET default_failure_period = 'WEEK'");
      String set = "UPDATE part_instance SET ";
      rejected(sql, "23514", set + "failure_percent_override = 0");
      rejected(sql, "23514", set + "failure_period_override = 'YEAR'");
      rejected(
          sql, "23514", set + "failure_percent_override = 101, failure_period_override = 'YEAR'");
      rejected(
          sql, "23514", set + "failure_percent_override = 0, failure_period_override = 'WEEK'");
      connection.setAutoCommit(false);
      assertThat(
              sql.executeUpdate(
                  set + "failure_percent_override = 0, failure_period_override = 'DAY'"))
          .isEqualTo(2);
      assertThat(sql.executeUpdate(set + "failure_percent_override = 100")).isEqualTo(2);
      connection.rollback();
    }
  }

  @Test
  void requiresValidGeneratedGeometryOrAnApprovedModel() throws SQLException {
    try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), "migrator", secret);
        var sql = connection.createStatement()) {
      rejected(sql, "23514", "TRUNCATE model_content CASCADE");
      String set = "UPDATE part_definition SET ";
      rejected(sql, "23514", set + "weight_kg = 0");
      rejected(sql, "23514", set + "length_mm = -1");
      rejected(sql, "23503", set + "geometry_generator = 'unknown'");
      rejected(sql, "23514", set + "geometry_parameters = '[]'");
      rejected(sql, "23514", set + "geometry_parameters = NULL");
      sql.execute(
          """
          INSERT INTO model_asset (id, storage_key, original_filename, source_url, author,
            licence_id, licence_url, original_sha256, processed_sha256, file_size_bytes,
            triangle_count, length_mm, width_mm, height_mm, approval_status)
          VALUES (gen_random_uuid(), 'bolt.glb', 'bolt.glb', 'https://example.org/bolt',
            'Test', 'CC0-1.0', 'https://example.org/license', repeat('a',64), repeat('b',64),
            1024, 12, 80, 24, 24, 'PENDING')
          """);
      String imported =
          set
              + """
              geometry_type = 'MODEL_FILE', geometry_generator = NULL, geometry_version = NULL,
              geometry_parameters = NULL, model_asset_id = (SELECT id FROM model_asset)
              """;
      rejected(sql, "23503", imported);
      rejected(sql, "23514", "UPDATE model_asset SET storage_key = 'renamed.glb'");
      rejected(sql, "23514", set + "model_asset_id = (SELECT id FROM model_asset)");
      connection.setAutoCommit(false);
      sql.executeUpdate("UPDATE model_asset SET approval_status = 'APPROVED'");
      rejected(sql, "23503", imported); // Approval alone cannot publish missing content.
      connection.rollback();
    }
  }

  @Test
  void runtimeCanReadSharedDefinitionsButCannotChangeData() throws SQLException {
    try (var connection = DriverManager.getConnection(postgres.getJdbcUrl(), "runtime", secret);
        var sql = connection.createStatement()) {
      try (var rows =
          sql.executeQuery(
              """
              SELECT count(DISTINCT p.id) AS plants, count(DISTINCT d.id) AS definitions
              FROM plant p JOIN assembly a ON a.plant_id = p.id
              JOIN part_instance i ON i.parent_assembly_id = a.id
              JOIN part_definition d ON d.id = i.definition_id
              JOIN material m ON m.id = d.material_id
              JOIN part_category c ON c.id = d.category_id
              """)) {
        assertThat(rows.next()).isTrue();
        assertThat(rows.getInt("plants")).isEqualTo(2);
        assertThat(rows.getInt("definitions")).isOne();
      }
      for (String table :
          new String[] {
            "plant",
            "assembly",
            "material",
            "part_category",
            "model_asset",
            "model_content",
            "geometry_generator",
            "part_definition",
            "part_instance",
            "app_user",
            "user_role"
          }) {
        sql.execute("SELECT * FROM " + table + " LIMIT 0");
        rejected(sql, "42501", "DELETE FROM " + table + " WHERE false");
      }
      rejected(sql, "42501", "UPDATE part_instance SET instance_code = 'changed'");
      rejected(sql, "42501", "INSERT INTO plant DEFAULT VALUES");
      rejected(sql, "42501", "CREATE TABLE public.extra (id uuid)");
    }
  }

  private static void rejected(Statement sql, String state, String command) {
    var failure = assertThrows(SQLException.class, () -> sql.execute(command), command);
    assertThat(failure.getSQLState()).as("%s (%s)", command, failure.getMessage()).isEqualTo(state);
  }
}
