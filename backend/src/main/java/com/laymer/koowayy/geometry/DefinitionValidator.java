package com.laymer.koowayy.geometry;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.io.IOException;
import java.util.HashMap;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Validate before committing a prepared catalogue. Schemas never come from the HTTP client. */
public final class DefinitionValidator {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final SchemaRegistry REGISTRY =
      SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12);

  private DefinitionValidator() {}

  public static void validate(JdbcClient jdbc) {
    var categories = new HashMap<String, Schema>();
    var generators = new HashMap<String, Schema>();
    jdbc.sql(
            """
            SELECT d.code, c.code AS category, c.property_schema, d.specific_properties,
                   d.geometry_generator, d.geometry_version, d.geometry_parameters
            FROM part_definition d JOIN part_category c ON d.category_id = c.id
            """)
        .query(rs -> {
          String code = rs.getString("code");
          String schema = rs.getString("property_schema");
          var category =
              categories.computeIfAbsent(
                  rs.getString("category"), key -> REGISTRY.getSchema(JSON.readTree(schema)));
          validateSchema(code, category, JSON.readTree(rs.getString("specific_properties")));
          String generator = rs.getString("geometry_generator");
          if (generator != null) {
            String key = generator + "-v" + rs.getInt("geometry_version");
            JsonNode parameters = JSON.readTree(rs.getString("geometry_parameters"));
            validateSchema(
                code, generators.computeIfAbsent(key, DefinitionValidator::load), parameters);
            checkDimensions(generator, parameters);
          }
        });
  }

  static Schema load(String key) {
    try (var stream =
        DefinitionValidator.class.getResourceAsStream("/geometry/" + key + ".schema.json")) {
      if (stream == null) throw new IllegalArgumentException("Unregistered generator " + key);
      return REGISTRY.getSchema(JSON.readTree(stream));
    } catch (IOException error) {
      throw new IllegalStateException("Cannot read generator schema", error);
    }
  }

  static void validateSchema(String code, Schema schema, JsonNode value) {
    var errors = schema.validate(value);
    if (!errors.isEmpty())
      throw new IllegalArgumentException(
          "Invalid definition " + code + " at " + errors.getFirst().getInstanceLocation());
  }

  static void checkDimensions(String generator, JsonNode p) {
    boolean valid =
        switch (generator) {
          case "washer", "gasket" -> mm(p, "innerDiameter") < mm(p, "outerDiameter");
          case "hex-bolt" ->
              mm(p, "threadLength") <= mm(p, "length")
                  && mm(p, "threadDiameter") < mm(p, "headAcrossFlats");
          case "hex-nut" -> mm(p, "threadDiameter") < mm(p, "acrossFlats");
          case "flange" -> {
            double circle = mm(p, "boltCircleDiameter");
            double hole = mm(p, "boltHoleDiameter");
            int count = p.get("boltHoleCount").intValue();
            yield circle - hole > mm(p, "boreDiameter")
                && circle + hole < mm(p, "outerDiameter")
                && (count == 1 || circle * Math.sin(Math.PI / count) > hole);
          }
          default -> true;
        };
    if (!valid) throw new IllegalArgumentException("Incompatible " + generator + " dimensions");
  }

  private static double mm(JsonNode parameters, String name) {
    return parameters.get(name + "Mm").doubleValue();
  }
}
