package com.laymer.koowayy.bootstrap.station;

import java.util.Map;
import java.util.UUID;

/** Shared catalogue entry. Extents are X, Z, Y in millimetres. Mass is in kilograms. */
record Stock(
    String code,
    String name,
    String material,
    double length,
    double width,
    double height,
    double weight,
    String generator,
    int version,
    Map<String, Object> parameters,
    UUID modelId) {
  Stock {
    if (code.isBlank() || name.isBlank() || material.isBlank())
      throw new IllegalArgumentException("Missing stock identity");
    for (double value : new double[] {length, width, height, weight}) {
      if (!Double.isFinite(value) || value <= 0)
        throw new IllegalArgumentException("Invalid size or mass for " + code);
    }
    parameters = Map.copyOf(parameters);
    if (modelId == null
        ? generator == null || version < 1
        : generator != null || version != 0 || !parameters.isEmpty()) {
      throw new IllegalArgumentException("Invalid geometry for " + code);
    }
  }

  static Stock generated(
      String code,
      String name,
      String material,
      double length,
      double width,
      double height,
      double weight,
      String generator,
      Map<String, Object> parameters) {
    return generated(code, name, material, length, width, height, weight, generator, 1, parameters);
  }

  static Stock generated(
      String code,
      String name,
      String material,
      double length,
      double width,
      double height,
      double weight,
      String generator,
      int version,
      Map<String, Object> parameters) {
    return new Stock(
        code, name, material, length, width, height, weight, generator, version, parameters, null);
  }

  static Stock model(
      String code,
      String name,
      String material,
      double length,
      double width,
      double height,
      double weight,
      UUID modelId) {
    return new Stock(
        code, name, material, length, width, height, weight, null, 0, Map.of(), modelId);
  }
}
