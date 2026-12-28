package com.laymer.koowayy.geometry;

import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.reliability.EffectiveProbability;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class DefinitionValidatorTest {
  private final JsonMapper json = JsonMapper.builder().build();

  @Test
  void acceptsRendererExamplesForEveryPackagedVersion() throws IOException {
    var resources =
        new PathMatchingResourcePatternResolver().getResources("classpath:/geometry/*.schema.json");
    org.assertj.core.api.Assertions.assertThat(resources).isNotEmpty();
    for (var resource : resources) {
      String key = resource.getFilename().replace(".schema.json", "");
      var schema = DefinitionValidator.load(key);
      var examples = json.readTree(resource.getContentAsByteArray()).get("examples");
      for (var parameters : examples) {
        DefinitionValidator.validateSchema(key, schema, parameters);
        DefinitionValidator.checkDimensions(key, parameters);
      }
    }
  }

  @Test
  void rejectsMalformedParametersForEveryPublishedGenerator() throws IOException {
    var resources =
        new PathMatchingResourcePatternResolver().getResources("classpath:/geometry/*.schema.json");
    org.assertj.core.api.Assertions.assertThat(resources).isNotEmpty();
    for (var resource : resources) {
      String key = resource.getFilename().replace(".schema.json", "");
      var schema = DefinitionValidator.load(key);
      var source = json.readTree(resource.getContentAsByteArray());
      var valid = source.at("/examples/0").asObject();
      DefinitionValidator.validateSchema(key, schema, valid);
      var extra = valid.deepCopy().put("extraParameter", 1);
      assertThrows(
          IllegalArgumentException.class,
          () -> DefinitionValidator.validateSchema(key, schema, extra),
          key);
      for (var field : valid.propertyNames()) {
        var rule = source.get("properties").get(field);
        var invalid = new ArrayList<JsonNode>();
        var missing = valid.deepCopy();
        missing.remove(field);
        invalid.add(missing);
        invalid.add(valid.deepCopy().putNull(field));
        for (String value : new String[] {"{}", "[]"}) {
          var malformed = valid.deepCopy();
          malformed.set(field, json.readTree(value));
          invalid.add(malformed);
        }
        if (rule.has("exclusiveMinimum"))
          invalid.add(valid.deepCopy().put(field, rule.get("exclusiveMinimum").doubleValue()));
        if (rule.has("minimum"))
          invalid.add(valid.deepCopy().put(field, rule.get("minimum").doubleValue() - 1));
        if (rule.has("maximum"))
          invalid.add(valid.deepCopy().put(field, rule.get("maximum").doubleValue() + 1));
        if ("integer".equals(rule.get("type").asString()))
          invalid.add(valid.deepCopy().put(field, valid.get(field).doubleValue() + 0.5));
        for (var vector : invalid) {
          assertThrows(
              IllegalArgumentException.class,
              () -> DefinitionValidator.validateSchema(key, schema, vector),
              key + " " + field + " " + vector.get(field));
        }
      }
    }
  }

  @ParameterizedTest
  @CsvSource({
    "flange-v1, boltCircleDiameterMm, 209",
    "flange-v2, neckDiameterMm, 101",
    "blind-flange-v1, boltHoleCount, 50",
    "hex-bolt-v1, pitchMm, 16",
    "hex-nut-v1, acrossFlatsMm, 15",
    "straight-pipe-v1, wallThicknessMm, 60",
    "pipe-elbow-v1, bendRadiusMm, 50",
    "pipe-tee-v1, branchOuterDiameterMm, 150",
    "pipe-reducer-v1, wallThicknessMm, 45",
    "shell-course-v1, wallThicknessMm, 5000",
    "shell-course-v1, bottomDiameterMm, 400",
    "pipe-support-v1, axisHeightMm, 65",
    "pipe-clamp-v1, boltHoleDiameterMm, 36",
    "steel-beam-v1, flangeThicknessMm, 100",
    "steel-column-v1, webThicknessMm, 201",
    "support-bracket-v1, thicknessMm, 60",
    "baseplate-v1, holeSpacingXMm, 290",
    "socket-screw-v1, socketDepthMm, 16",
    "threaded-rod-v1, pitchMm, 17",
    "stair-tread-v1, barWidthMm, 30",
    "ball-valve-body-v1, stemDiameterMm, 200",
    "pressure-relief-valve-v1, outletReachMm, 70",
    "handwheel-v1, spokeCount, 100",
    "electric-motor-v1, finHeightMm, 120",
    "pressure-vessel-v1, headDepthMm, 751",
    "pressure-gauge-v1, stemDiameterMm, 999",
    "round-cover-v1, wallThicknessMm, 90",
    "box-enclosure-v1, lidThicknessMm, 91",
    "exchanger-plate-v1, portSpacingYMm, 1",
    "exchanger-frame-v1, portSpacingZMm, 370",
    "pump-casing-v1, suctionReachMm, 90"
  })
  void rejectsIncompatibleDimensions(String key, String field, int badValue) throws IOException {
    try (var stream = getClass().getResourceAsStream("/geometry/" + key + ".schema.json")) {
      var parameters = json.readTree(stream).get("examples").get(0).asObject();
      parameters.put(field, badValue);
      DefinitionValidator.validateSchema(key, DefinitionValidator.load(key), parameters);
      assertThrows(
          IllegalArgumentException.class,
          () -> DefinitionValidator.checkDimensions(key, parameters));
    }
  }

  @Test
  void rejectsArbitraryShellSweeps() throws IOException {
    try (var stream = getClass().getResourceAsStream("/geometry/shell-course-v1.schema.json")) {
      var parameters = json.readTree(stream).get("examples").get(0).asObject();
      parameters.put("sweepDegrees", 270);
      assertThrows(
          IllegalArgumentException.class,
          () -> DefinitionValidator.validateParameters("shell-course", 1, parameters));
    }
  }

  @Test
  void rejectsMalformedGeometryAndUnknownVersions() {
    var schema = DefinitionValidator.load("washer-v1");
    var washer =
        json.readTree(
                """
                {"innerDiameterMm":17,"outerDiameterMm":30,"thicknessMm":3}
                """)
            .deepCopy();
    DefinitionValidator.validateSchema("washer", schema, washer);
    var invalid = washer.asObject();
    invalid.put("extra", 1);
    assertThrows(
        IllegalArgumentException.class,
        () -> DefinitionValidator.validateSchema("washer", schema, invalid));
    invalid.remove("extra");
    invalid.put("outerDiameterMm", 15);
    assertThrows(
        IllegalArgumentException.class,
        () -> DefinitionValidator.checkDimensions("washer-v1", invalid));
    invalid.put("thicknessMm", 0);
    assertThrows(
        IllegalArgumentException.class,
        () -> DefinitionValidator.validateSchema("washer", schema, invalid));
    assertThrows(IllegalArgumentException.class, () -> DefinitionValidator.load("washer-v999"));
  }

  @Test
  void rejectsPartialOverrides() {
    assertThrows(
        IllegalArgumentException.class,
        () -> EffectiveProbability.resolve(BigDecimal.ONE, "YEAR", BigDecimal.ZERO, null));
  }
}
