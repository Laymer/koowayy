package com.laymer.koowayy.catalogue;

import java.math.BigDecimal;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public record Definition(
    UUID id,
    String code,
    String name,
    String description,
    String category,
    UUID categoryId,
    String material,
    UUID materialId,
    Dimensions dimensionsMm,
    BigDecimal weightKg,
    Geometry geometry,
    JsonNode specificProperties,
    Probability defaultFailureProbability,
    int revision) {

  public record Dimensions(BigDecimal length, BigDecimal width, BigDecimal height) {}

  public record Probability(BigDecimal percent, String period) {}

  public sealed interface Geometry permits GeneratedGeometry, ModelGeometry {}

  public record GeneratedGeometry(String type, String generator, int version, JsonNode parameters)
      implements Geometry {}

  public record ModelGeometry(String type, String url) implements Geometry {}
}
