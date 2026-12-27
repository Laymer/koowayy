package com.laymer.koowayy.plant;

import com.laymer.koowayy.catalogue.CatalogueQueries;
import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.reliability.EffectiveProbability;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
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

  // Each publication stores the totals of every assembly, so the root assemblies are enough here.
  // Without them there are no bounds, which gives a 503.
  private static final String PLANTS =
      """
      SELECT p.id, p.code, p.name, p.description, p.scene_revision, c.assembly_count, c.part_count,
             CASE WHEN c.complete THEN p.bounds END AS bounds
      FROM plant p CROSS JOIN LATERAL (
        SELECT count(*) + sum(s.descendant_assembly_count) AS assembly_count,
               sum(s.descendant_part_count) AS part_count,
               bool_and(s.assembly_id IS NOT NULL) AS complete
        FROM assembly a
        LEFT JOIN assembly_summary s ON s.assembly_id = a.id AND s.scene_revision = p.scene_revision
        WHERE a.plant_id = p.id AND a.parent_assembly_id IS NULL
      ) c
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

  // Each assembly counts its own parts as well as those on descendant assemblies. The direct child
  // count excludes physical parts. Without a summary there are no bounds, which gives a 503.
  private static final String ASSEMBLIES =
      """
      SELECT a.id, a.plant_id, a.parent_assembly_id, a.code, a.name, a.description, a.assembly_type,
             a.position_x, a.position_y, a.position_z, a.rotation_x, a.rotation_y, a.rotation_z,
             a.properties, a.sort_order, s.bounds, s.direct_child_count, s.descendant_part_count
      FROM plant p %s
      LEFT JOIN assembly_summary s ON s.assembly_id = a.id AND s.scene_revision = p.scene_revision
      WHERE p.id = :plant
      ORDER BY a.sort_order, a.id
      """;

  List<Assembly> assemblies(UUID plant, UUID parent) {
    // A leaf gives one empty row. A missing or cross-plant parent gives none.
    var query =
        parent == null
            ? jdbc.sql(
                ASSEMBLIES.formatted(
                    "LEFT JOIN assembly a ON a.plant_id = p.id AND a.parent_assembly_id IS NULL"))
            : jdbc.sql(
                    ASSEMBLIES.formatted(
                        """
                        JOIN assembly parent ON parent.plant_id = p.id AND parent.id = :parent
                        LEFT JOIN assembly a ON a.plant_id = p.id AND a.parent_assembly_id = parent.id
                        """))
                .param("parent", parent);
    return query
        .param("plant", plant)
        .query(rows -> {
          if (!rows.next()) throw notFound();
          var results = new ArrayList<Assembly>();
          if (rows.getObject("id") != null) {
            do results.add(readAssembly(rows, results.size()));
            while (rows.next());
          }
          return results;
        });
  }

  Assembly assembly(UUID plant, UUID assembly) {
    return jdbc.sql(
            ASSEMBLIES.formatted("JOIN assembly a ON a.plant_id = p.id AND a.id = :assembly"))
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
        row.getLong("direct_child_count"),
        row.getLong("descendant_part_count"));
  }

  Part part(UUID plant, UUID part) {
    return jdbc.sql(
            """
            SELECT i.parent_assembly_id, i.instance_code, i.properties,
                   i.position_x, i.position_y, i.position_z, i.rotation_x, i.rotation_y, i.rotation_z,
                   i.failure_percent_override, i.failure_period_override, %s
            FROM part_instance i JOIN (%s) ON d.id = i.definition_id
            WHERE i.plant_id = ? AND i.id = ?
            """
                .formatted(CatalogueQueries.DEFINITION_COLUMNS, CatalogueQueries.DEFINITION_TABLES))
        .params(plant, part)
        .query((row, index) -> {
          var definition = catalogue.mapDefinition(row, index);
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
