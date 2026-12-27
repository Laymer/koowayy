package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.SeedIds.id;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** Parent-first construction guarantees reachability and a stable inventory order. */
public final class Station {
  static final String CODE = "KDH-001";
  static final String CITY = "HBC-001";
  static final String NUCLEAR = "MNP-001";

  private final Map<String, Map<String, Object>> properties = new LinkedHashMap<>();

  void properties(String assembly, Map<String, Object> value) {
    requireParent(assembly);
    properties.put(assembly, Map.copyOf(value));
  }

  Map<String, Object> properties(String assembly) {
    return properties.getOrDefault(assembly, Map.of());
  }

  private final String plantCode;

  Station() {
    this(CODE);
  }

  Station(String plantCode) {
    if (plantCode.isBlank()) throw new IllegalArgumentException("Missing plant identity");
    this.plantCode = plantCode;
  }

  String plantCode() {
    return plantCode;
  }

  UUID plantId() {
    return id("plant", plantCode);
  }

  UUID assemblyId(String code) {
    return code == null ? null : id("assembly", plantCode + "/" + code);
  }

  record Assembly(String parent, String code, String name, String type, Pose pose) {}

  record Part(String plantCode, String parent, String code, Stock item, Pose pose) {
    UUID uuid() {
      return id("instance", plantCode + "/" + code);
    }
  }

  private final Map<String, Assembly> hierarchy = new LinkedHashMap<>();
  private final Map<String, Part> instances = new LinkedHashMap<>();
  private final Map<String, Stock> catalogue = new LinkedHashMap<>();

  void assembly(String parent, String code, String name, String type, Pose pose) {
    if (parent != null) requireParent(parent);
    if (code.isBlank() || name.isBlank() || type.isBlank())
      throw new IllegalArgumentException("Missing assembly identity");
    var assembly = new Assembly(parent, code, name, type, Objects.requireNonNull(pose));
    if (instances.containsKey(code) || hierarchy.putIfAbsent(code, assembly) != null)
      throw duplicate(code);
  }

  void part(String assembly, String suffix, Stock item, Pose pose) {
    requireParent(assembly);
    if (suffix.isBlank()) throw new IllegalArgumentException("Missing part suffix");
    // Retain links to the original demonstration joint on the maintenance bench.
    if (plantCode.equals(CODE) && assembly.equals("J-101")) {
      suffix = suffix.equals("G") ? "G01" : suffix.replaceFirst("([1-8])$", "0$1");
    }
    String code = assembly + "-" + suffix;
    var part = new Part(plantCode, assembly, code, item, Objects.requireNonNull(pose));
    if (hierarchy.containsKey(code) || instances.containsKey(code)) throw duplicate(code);
    var existing = catalogue.putIfAbsent(item.code(), item);
    if (existing != null && !existing.equals(item))
      throw new IllegalArgumentException("Conflicting definition " + item.code());
    instances.put(code, part);
  }

  private void requireParent(String parent) {
    if (!hierarchy.containsKey(parent))
      throw new IllegalArgumentException("Unknown parent " + parent);
  }

  private static IllegalArgumentException duplicate(String code) {
    return new IllegalArgumentException("Duplicate engineering code " + code);
  }

  List<Assembly> assemblies() {
    return List.copyOf(hierarchy.values());
  }

  List<Part> parts() {
    return List.copyOf(instances.values());
  }

  List<Stock> definitions() {
    return List.copyOf(catalogue.values());
  }
}
