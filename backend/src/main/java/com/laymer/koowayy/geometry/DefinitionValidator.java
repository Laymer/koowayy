package com.laymer.koowayy.geometry;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.io.IOException;
import java.util.HashMap;
import java.util.regex.Pattern;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Validate before committing a prepared catalogue. Schemas never come from the HTTP client. */
public final class DefinitionValidator {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final SchemaRegistry REGISTRY =
      SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12);

  private DefinitionValidator() {}

  private static final Pattern FILE =
      Pattern.compile("([a-z][a-z0-9-]*)-v([1-9][0-9]*)\\.schema\\.json");

  /** Discover the same versioned schema resources in classes and executable jars. */
  public static void register(JdbcClient jdbc) {
    try {
      var resources =
          new PathMatchingResourcePatternResolver()
              .getResources("classpath:/geometry/*.schema.json");
      if (resources.length == 0) throw new IllegalStateException("Missing geometry schemas");
      for (var resource : resources) {
        var match = FILE.matcher(resource.getFilename());
        if (!match.matches())
          throw new IllegalStateException("Invalid geometry schema name " + resource);
        jdbc.sql(
                "INSERT INTO geometry_generator (name,version) VALUES (?,?) ON CONFLICT DO NOTHING")
            .params(match.group(1), Integer.parseInt(match.group(2)))
            .update();
      }
    } catch (IOException error) {
      throw new IllegalStateException("Cannot discover geometry schemas", error);
    }
  }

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
            checkDimensions(key, parameters);
          }
        });
  }

  /** Check a generated item before a template is installed in PostgreSQL. */
  public static void validateParameters(String generator, int version, JsonNode parameters) {
    if (!generator.matches("[a-z][a-z0-9-]*") || version < 1)
      throw new IllegalArgumentException("Invalid generator");
    String key = generator + "-v" + version;
    validateSchema(key, load(key), parameters);
    checkDimensions(key, parameters);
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

  static void checkDimensions(String key, JsonNode parameters) {
    if (!new GeneratorDimensions(parameters).valid(key)) {
      throw new IllegalArgumentException("Incompatible " + key + " dimensions");
    }
  }
}
