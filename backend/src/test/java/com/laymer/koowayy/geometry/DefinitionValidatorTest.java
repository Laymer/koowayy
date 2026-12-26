package com.laymer.koowayy.geometry;

import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.reliability.EffectiveProbability;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class DefinitionValidatorTest {
  private final JsonMapper json = JsonMapper.builder().build();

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
        () -> DefinitionValidator.checkDimensions("washer", invalid));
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
