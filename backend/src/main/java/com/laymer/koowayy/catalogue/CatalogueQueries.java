package com.laymer.koowayy.catalogue;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.laymer.koowayy.reliability.EffectiveProbability;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Repository
public class CatalogueQueries {
  record Page<T>(int page, int size, long totalElements, List<T> items) {}

  record Category(
      UUID id,
      String code,
      String name,
      String description,
      JsonNode propertySchema,
      JsonNode propertyMetadata) {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Material(
      UUID id,
      String code,
      String name,
      String description,
      String baseColour,
      double metalness,
      double roughness,
      UUID textureId) {}

  record Occurrence(
      UUID id,
      UUID plantId,
      UUID parentAssemblyId,
      UUID definitionId,
      String instanceCode,
      String plantName,
      String parentAssemblyCode,
      String parentAssemblyName,
      EffectiveProbability failureProbability) {}

  /** For a query of {@link #DEFINITION_TABLES}. {@link #mapDefinition} reads the result. */
  public static final String DEFINITION_COLUMNS =
      """
      d.id, d.code, d.name, d.description, c.code AS category, d.category_id,
      m.name AS material, d.material_id, d.length_mm, d.width_mm, d.height_mm, d.weight_kg,
      d.geometry_type, d.geometry_generator, d.geometry_version, d.geometry_parameters,
      d.model_asset_id, d.specific_properties, d.default_failure_percent,
      d.default_failure_period, d.revision
      """;

  public static final String DEFINITION_TABLES =
      """
      part_definition d
      JOIN part_category c ON c.id = d.category_id
      JOIN material m ON m.id = d.material_id
      """;

  private static final String DEFINITION_SELECT =
      "SELECT " + DEFINITION_COLUMNS + "FROM " + DEFINITION_TABLES;

  // strpos treats percent signs, underscores and backslashes as literal search text.
  private static final String FILTERS =
      """
      WHERE (strpos(lower(d.name), lower(:q)) > 0 OR strpos(lower(d.code), lower(:q)) > 0)
        AND (CAST(:category AS uuid) IS NULL OR d.category_id = :category)
        AND (CAST(:material AS uuid) IS NULL OR d.material_id = :material)
      """;

  private final JdbcClient jdbc;
  private final ObjectMapper json;

  public CatalogueQueries(JdbcClient jdbc, ObjectMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  List<Category> categories() {
    return jdbc.sql(
            """
            SELECT id, code, name, description, property_schema, property_metadata
            FROM part_category ORDER BY name, id
            """)
        .query((rs, row) ->
            new Category(
                rs.getObject("id", UUID.class),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("description"),
                json.readTree(rs.getString("property_schema")),
                json.readTree(rs.getString("property_metadata"))))
        .list();
  }

  public List<Material> materials() {
    return jdbc.sql(
            """
            SELECT id, code, name, description, base_colour, metalness, roughness, texture_id
            FROM material ORDER BY name, id
            """)
        .query(Material.class)
        .list();
  }

  public List<Definition> plantDefinitions(UUID plant) {
    return jdbc.sql(
            DEFINITION_SELECT
                + "WHERE EXISTS (SELECT FROM part_instance i WHERE i.plant_id = ? AND i.definition_id = d.id) ORDER BY d.id")
        .param(plant)
        .query(this::mapDefinition)
        .list();
  }

  Definition definition(UUID id) {
    return jdbc.sql(DEFINITION_SELECT + "WHERE d.id = ?")
        .param(id)
        .query(this::mapDefinition)
        .optional()
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
  }

  Page<Definition> definitions(
      String q, UUID categoryId, UUID materialId, String sort, int page, int size) {
    String order =
        switch (sort) {
          case "name" -> "ORDER BY d.name, d.id";
          case "code" -> "ORDER BY d.code, d.id";
          default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        };
    var params =
        new MapSqlParameterSource()
            .addValue("q", q)
            .addValue("category", categoryId)
            .addValue("material", materialId);
    long total =
        jdbc.sql("SELECT count(*) FROM part_definition d " + FILTERS)
            .paramSource(params)
            .query(Long.class)
            .single();
    var items =
        jdbc.sql(DEFINITION_SELECT + FILTERS + order + " LIMIT :size OFFSET :offset")
            .paramSource(params.addValue("size", size).addValue("offset", (long) page * size))
            .query(this::mapDefinition)
            .list();
    return new Page<>(page, size, total, items);
  }

  Page<Occurrence> occurrences(UUID id, int page, int size) {
    // A definition without instances must still return an empty page, not a 404.
    long total =
        jdbc.sql(
                """
                SELECT count(i.id)
                FROM part_definition d LEFT JOIN part_instance i ON i.definition_id = d.id
                WHERE d.id = ? GROUP BY d.id
                """)
            .param(id)
            .query(Long.class)
            .optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    var items =
        jdbc.sql(
                """
                SELECT i.id, i.plant_id, i.parent_assembly_id, i.instance_code, p.name AS plant_name,
                       a.code AS parent_code, a.name AS parent_name, d.default_failure_percent,
                       d.default_failure_period, i.failure_percent_override, i.failure_period_override
                FROM part_instance i
                JOIN plant p ON p.id = i.plant_id
                JOIN assembly a ON a.id = i.parent_assembly_id AND a.plant_id = i.plant_id
                JOIN part_definition d ON d.id = i.definition_id
                WHERE i.definition_id = ?
                ORDER BY i.plant_id, i.instance_code, i.id LIMIT ? OFFSET ?
                """)
            .params(id, size, (long) page * size)
            .query((rs, row) ->
                new Occurrence(
                    rs.getObject("id", UUID.class),
                    rs.getObject("plant_id", UUID.class),
                    rs.getObject("parent_assembly_id", UUID.class),
                    id,
                    rs.getString("instance_code"),
                    rs.getString("plant_name"),
                    rs.getString("parent_code"),
                    rs.getString("parent_name"),
                    EffectiveProbability.resolve(
                        rs.getBigDecimal("default_failure_percent"),
                        rs.getString("default_failure_period"),
                        rs.getBigDecimal("failure_percent_override"),
                        rs.getString("failure_period_override"))))
            .list();
    return new Page<>(page, size, total, items);
  }

  public Definition mapDefinition(ResultSet rs, int row) throws SQLException {
    String type = rs.getString("geometry_type");
    Definition.Geometry geometry =
        switch (type) {
          case "GENERATED" ->
              new Definition.GeneratedGeometry(
                  type,
                  rs.getString("geometry_generator"),
                  rs.getInt("geometry_version"),
                  json.readTree(rs.getString("geometry_parameters")));
          case "MODEL_FILE" ->
              new Definition.ModelGeometry(
                  type, "/api/v1/models/" + rs.getObject("model_asset_id", UUID.class));
          default -> throw new SQLException("Unknown geometry type");
        };
    return new Definition(
        rs.getObject("id", UUID.class),
        rs.getString("code"),
        rs.getString("name"),
        rs.getString("description"),
        rs.getString("category"),
        rs.getObject("category_id", UUID.class),
        rs.getString("material"),
        rs.getObject("material_id", UUID.class),
        new Definition.Dimensions(
            rs.getBigDecimal("length_mm"),
            rs.getBigDecimal("width_mm"),
            rs.getBigDecimal("height_mm")),
        rs.getBigDecimal("weight_kg"),
        geometry,
        json.readTree(rs.getString("specific_properties")),
        new Definition.Probability(
            rs.getBigDecimal("default_failure_percent"), rs.getString("default_failure_period")),
        rs.getInt("revision"));
  }
}
