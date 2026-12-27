package com.laymer.koowayy.bootstrap.station;

import java.math.BigDecimal;
import java.util.Map;

/** Synthetic annual percentages for the sample catalogue. No prediction or simulation. */
record Ratings(
    String category,
    String label,
    String property,
    String propertyLabel,
    String unit,
    Number value,
    BigDecimal percent) {
  static Ratings of(Stock item) {
    if (item.code().startsWith("HC-"))
      return new Ratings(
          "URBAN_INFRASTRUCTURE",
          "Urban infrastructure",
          "heightMm",
          "Height",
          "mm",
          item.height(),
          BigDecimal.valueOf(1, 2));
    if (item.code().startsWith("MN-"))
      return new Ratings(
          "PLANT_EQUIPMENT",
          "Plant equipment and structures",
          "heightMm",
          "Height",
          "mm",
          item.height(),
          BigDecimal.valueOf(1, 2));
    if (item.modelId() != null)
      return new Ratings(
          "IMPELLER",
          "Impellers",
          "outerDiameterMm",
          "Outer diameter",
          "mm",
          item.length(),
          BigDecimal.valueOf(35, 2));
    if (item.code().equals("PM-CHECK-BODY"))
      return new Ratings(
          "CHECK",
          "Check valves",
          "pressureClass",
          "Pressure class",
          "bar",
          16,
          BigDecimal.valueOf(45, 2));
    if (item.code().startsWith("EQ-") && item.generator().equals("straight-pipe"))
      return new Ratings(
          "ROTATING",
          "Drive components",
          "outerDiameterMm",
          "Outer diameter",
          "mm",
          (Number) item.parameters().get("outerDiameterMm"),
          BigDecimal.valueOf(18, 2));
    return switch (item.generator()) {
      case "electric-motor" ->
          new Ratings(
              "DRIVE",
              "Electric motors",
              "ratedPowerKw",
              "Rated power",
              "kW",
              15,
              BigDecimal.valueOf(75, 2));
      case "pump-casing" ->
          new Ratings(
              "PUMP",
              "Pump casings",
              "ratedFlow",
              "Rated flow",
              "m³/h",
              110,
              BigDecimal.valueOf(25, 2));
      case "pressure-gauge" ->
          new Ratings(
              "GAUGE",
              "Pressure gauges",
              "rangeBar",
              "Full scale",
              "bar",
              25,
              BigDecimal.valueOf(55, 2));
      case "pressure-relief-valve" ->
          new Ratings(
              "RELIEF",
              "Pressure relief valves",
              "setPressureBar",
              "Set pressure",
              "bar",
              10,
              BigDecimal.valueOf(4, 1));
      case "pressure-vessel" ->
          new Ratings(
              "VESSEL",
              "Expansion vessels",
              "designPressureBar",
              "Design pressure",
              "bar",
              16,
              BigDecimal.valueOf(12, 2));
      case "ball-valve-body", "handwheel" ->
          new Ratings(
              "VALVE",
              "Valve components",
              "pressureClass",
              "Pressure class",
              "bar",
              16,
              BigDecimal.valueOf(5, 1));
      case "exchanger-frame", "exchanger-plate" ->
          new Ratings(
              "EXCHANGER",
              "Heat exchanger components",
              "designTemperature",
              "Design temperature",
              "°C",
              130,
              BigDecimal.valueOf(15, 2));
      case "straight-pipe", "pipe-elbow", "pipe-tee", "pipe-reducer", "flange", "blind-flange" ->
          new Ratings(
              "PIPEWORK",
              "Pipework and flanges",
              "pressureClass",
              "Pressure class",
              "bar",
              16,
              BigDecimal.valueOf(8, 2));
      case "gasket" ->
          new Ratings(
              "SEAL",
              "Seals",
              "maxTemperature",
              "Maximum temperature",
              "°C",
              140,
              BigDecimal.valueOf(6, 1));
      case "hex-bolt", "socket-screw", "hex-nut", "threaded-rod" ->
          new Ratings(
              "THREAD",
              "Threaded hardware",
              "threadDiameterMm",
              "Thread diameter",
              "mm",
              (Number) item.parameters().get("threadDiameterMm"),
              BigDecimal.valueOf(5, 2));
      case "washer" ->
          new Ratings(
              "WASHERS",
              "Plain washers",
              "innerDiameterMm",
              "Inner diameter",
              "mm",
              (Number) item.parameters().get("innerDiameterMm"),
              BigDecimal.valueOf(2, 2));
      default ->
          new Ratings(
              "SUPPORT",
              "Structure and accessories",
              "heightMm",
              "Height",
              "mm",
              item.height(),
              BigDecimal.valueOf(1, 2));
    };
  }

  Map<String, Object> schema() {
    return Map.of(
        "type",
        "object",
        "required",
        java.util.List.of(property),
        "additionalProperties",
        false,
        "properties",
        Map.of(property, Map.of("type", "number", "exclusiveMinimum", 0)));
  }

  Map<String, Object> metadata() {
    return Map.of(property, Map.of("label", propertyLabel, "unit", unit));
  }

  Map<String, Number> properties() {
    return Map.of(property, value);
  }

  /** Null means inherit. Key the sample by engineering code, independent of insertion order. */
  static BigDecimal override(Station.Part part) {
    int bucket = Math.floorMod(part.uuid().hashCode(), 100);
    return switch (bucket) {
      case 0 -> BigDecimal.ZERO;
      case 1, 2, 3, 4 -> of(part.item()).percent().multiply(BigDecimal.valueOf(15, 1));
      default -> null;
    };
  }
}
