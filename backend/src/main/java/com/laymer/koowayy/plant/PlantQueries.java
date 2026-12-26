package com.laymer.koowayy.plant;

import com.laymer.koowayy.catalogue.CatalogueQueries;
import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.reliability.EffectiveProbability;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Repository
class PlantQueries {
  record Vector3(double x, double y, double z) {}

  record Bounds(Vector3 min, Vector3 max) {}

  record Plant(
      UUID id,
      String code,
      String name,
      String description,
      long assemblyCount,
      long partCount,
      long sceneRevision,
      Bounds bounds) {}

  record Assembly(
      UUID id,
      UUID plantId,
      UUID parentAssemblyId,
      String code,
      String name,
      String description,
      String assemblyType,
      Vector3 position,
      Vector3 rotation,
      Bounds bounds,
      JsonNode properties,
      int sortOrder,
      long directChildCount,
      long descendantPartCount) {}

  record Part(
      UUID id,
      UUID plantId,
      UUID parentAssemblyId,
      String instanceCode,
      Vector3 position,
      Vector3 rotation,
      EffectiveProbability failureProbability,
      JsonNode properties,
      Definition definition) {}

  private final JdbcClient jdbc;
  private final ObjectMapper json;
  private final CatalogueQueries catalogue;

  PlantQueries(JdbcClient jdbc, ObjectMapper json, CatalogueQueries catalogue) {
    this.jdbc = jdbc;
    this.json = json;
    this.catalogue = catalogue;
  }

  private static final String PLANTS =
      """
      SELECT p.id, p.code, p.name, p.description, p.scene_revision, p.bounds,
             (SELECT count(*) FROM assembly WHERE plant_id = p.id) AS assembly_count,
             (SELECT count(*) FROM part_instance WHERE plant_id = p.id) AS part_count
      FROM plant p
      """;

  List<Plant> plants() {
    return jdbc.sql(PLANTS + " ORDER BY p.name, p.id").query(this::readPlant).list();
  }

  Plant plant(UUID id) {
    return jdbc.sql(PLANTS + " WHERE p.id = ?")
        .param(id)
        .query(this::readPlant)
        .optional()
        .orElseThrow(PlantQueries::notFound);
  }

  private Plant readPlant(ResultSet row, int index) throws SQLException {
    return new Plant(
        row.getObject("id", UUID.class),
        row.getString("code"),
        row.getString("name"),
        row.getString("description"),
        row.getLong("assembly_count"),
        row.getLong("part_count"),
        row.getLong("scene_revision"),
        bounds(row));
  }

  // Walk only the requested subtrees. Each starting assembly counts its own parts as well
  // as those on descendant assemblies. The direct child count excludes physical parts.
  private static final String ASSEMBLIES =
      """
      WITH RECURSIVE selected AS (
        SELECT id, plant_id, parent_assembly_id, code, name, description, assembly_type,
               position_x, position_y, position_z, rotation_x, rotation_y, rotation_z,
               bounds, properties, sort_order
        FROM assembly WHERE plant_id = :plant AND %s
      ), subtree(root, id) AS (
        SELECT id, id FROM selected
        UNION ALL
        SELECT s.root, a.id FROM subtree s
        JOIN assembly a ON a.plant_id = :plant AND a.parent_assembly_id = s.id
      ), counts AS (
        SELECT s.root, count(i.id) AS part_count FROM subtree s
        LEFT JOIN part_instance i ON i.plant_id = :plant AND i.parent_assembly_id = s.id
        GROUP BY s.root
      )
      SELECT a.*, c.part_count,
             (SELECT count(*) FROM assembly
              WHERE plant_id = :plant AND parent_assembly_id = a.id) AS child_count
      FROM selected a JOIN counts c ON c.root = a.id
      ORDER BY a.sort_order, a.id
      """;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  List<Assembly> assemblies(UUID plant, UUID parent) {
    var predicate = parent == null ? "parent_assembly_id IS NULL" : "parent_assembly_id = :parent";
    var query = jdbc.sql(ASSEMBLIES.formatted(predicate)).param("plant", plant);
    if (parent != null) {
      query.param("parent", parent);
    }
    var results = query.query(this::readAssembly).list();
    if (results.isEmpty()) {
      // A leaf and a missing or cross-plant parent both yield zero rows.
      var exists =
          parent == null
              ? jdbc.sql("SELECT 1 FROM plant WHERE id = ?").param(plant)
              : jdbc.sql("SELECT 1 FROM assembly WHERE plant_id = ? AND id = ?")
                  .params(plant, parent);
      exists.query(Integer.class).optional().orElseThrow(PlantQueries::notFound);
    }
    return results;
  }

  Assembly assembly(UUID plant, UUID assembly) {
    return jdbc.sql(ASSEMBLIES.formatted("id = :assembly"))
        .param("plant", plant)
        .param("assembly", assembly)
        .query(this::readAssembly)
        .optional()
        .orElseThrow(PlantQueries::notFound);
  }

  private Assembly readAssembly(ResultSet row, int index) throws SQLException {
    return new Assembly(
        row.getObject("id", UUID.class),
        row.getObject("plant_id", UUID.class),
        row.getObject("parent_assembly_id", UUID.class),
        row.getString("code"),
        row.getString("name"),
        row.getString("description"),
        row.getString("assembly_type"),
        vector(row, "position"),
        vector(row, "rotation"),
        bounds(row),
        json.readTree(row.getString("properties")),
        row.getInt("sort_order"),
        row.getLong("child_count"),
        row.getLong("part_count"));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  Part part(UUID plant, UUID part) {
    return jdbc.sql(
            """
            SELECT parent_assembly_id, instance_code, definition_id, properties,
                   position_x, position_y, position_z, rotation_x, rotation_y, rotation_z,
                   failure_percent_override, failure_period_override
            FROM part_instance WHERE plant_id = ? AND id = ?
            """)
        .params(plant, part)
        .query((row, index) -> {
          var definition = catalogue.definition(row.getObject("definition_id", UUID.class));
          var defaults = definition.defaultFailureProbability();
          var effective =
              EffectiveProbability.resolve(
                  defaults.percent(),
                  defaults.period(),
                  row.getBigDecimal("failure_percent_override"),
                  row.getString("failure_period_override"));
          return new Part(
              part,
              plant,
              row.getObject("parent_assembly_id", UUID.class),
              row.getString("instance_code"),
              vector(row, "position"),
              vector(row, "rotation"),
              effective,
              json.readTree(row.getString("properties")),
              definition);
        })
        .optional()
        .orElseThrow(PlantQueries::notFound);
  }

  private Bounds bounds(ResultSet row) throws SQLException {
    String value = row.getString("bounds");
    if (value == null) {
      throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return json.readValue(value, Bounds.class);
  }

  private static Vector3 vector(ResultSet row, String prefix) throws SQLException {
    return new Vector3(
        row.getDouble(prefix + "_x"), row.getDouble(prefix + "_y"), row.getDouble(prefix + "_z"));
  }

  private static ResponseStatusException notFound() {
    return new ResponseStatusException(HttpStatus.NOT_FOUND);
  }
}
