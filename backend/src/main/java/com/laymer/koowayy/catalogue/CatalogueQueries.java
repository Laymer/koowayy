package com.laymer.koowayy.catalogue;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.laymer.koowayy.reliability.EffectiveProbability;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.RowMapper;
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
    // One statement gives both reads the same PostgreSQL snapshot, even for an empty page.
    return jdbc.sql(
            """
            SELECT t.total, d.*
            FROM (SELECT count(*) AS total FROM part_definition d %s) t
            LEFT JOIN (%s %s %s LIMIT :size OFFSET :offset) d ON true
            %s
            """
                .formatted(FILTERS, DEFINITION_SELECT, FILTERS, order, order))
        .paramSource(params.addValue("size", size).addValue("offset", (long) page * size))
        .query(readPage(page, size, this::mapDefinition));
  }

  Page<Occurrence> occurrences(UUID id, int page, int size) {
    // (plant_id, instance_code) is unique. Walk the occurrences index from the
    // nearer end, then join only the requested page and restore ascending order.
    // The limit on the union also bounds the planner estimate for the joins.
    return jdbc.sql(
            """
            WITH target AS (
              SELECT d.id, d.default_failure_percent, d.default_failure_period,
                     coalesce(c.total,0) AS total, coalesce(c.total,0) - :offset AS remaining
              FROM part_definition d
              LEFT JOIN definition_occurrence_count c ON c.definition_id = d.id
              WHERE d.id = :id
            )
            SELECT d.total, i.id, i.plant_id, i.parent_assembly_id, i.instance_code,
                   p.name AS plant_name, a.code AS parent_code, a.name AS parent_name,
                   d.default_failure_percent, d.default_failure_period,
                   i.failure_percent_override, i.failure_period_override
            FROM target d
            LEFT JOIN LATERAL (
              (SELECT * FROM part_instance
               WHERE definition_id = d.id AND :offset < d.remaining - :size
               ORDER BY plant_id, instance_code LIMIT :size OFFSET :offset)
              UNION ALL
              (SELECT * FROM part_instance
               WHERE definition_id = d.id AND :offset >= d.remaining - :size
               ORDER BY plant_id DESC, instance_code DESC
               LIMIT least(:size, greatest(0, d.remaining)) OFFSET greatest(0, d.remaining - :size))
              LIMIT :size
            ) i ON true
            LEFT JOIN plant p ON p.id = i.plant_id
            LEFT JOIN assembly a ON a.id = i.parent_assembly_id AND a.plant_id = i.plant_id
            ORDER BY i.plant_id, i.instance_code
            """)
        .param("id", id)
        .param("offset", (long) page * size)
        .param("size", size)
        .query(
            readPage(
                page,
                size,
                (rs, row) ->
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
                            rs.getString("failure_period_override")))));
  }

  // A missing definition returns no row. Empty pages retain one totals-only row.
  private static <T> ResultSetExtractor<Page<T>> readPage(int page, int size, RowMapper<T> mapper) {
    return rows -> {
      if (!rows.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      long total = rows.getLong("total");
      var items = new ArrayList<T>();
      if (rows.getObject("id") != null) {
        do items.add(mapper.mapRow(rows, items.size()));
        while (rows.next());
      }
      return new Page<>(page, size, total, items);
    };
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
