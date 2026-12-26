package com.laymer.koowayy.bootstrap.joint;

import static com.laymer.koowayy.bootstrap.joint.JointSeed.id;

import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

/** Shared catalogue entries for the illustrative joint. Dimensions are millimetres. */
final class JointCatalogue {
  static final int FLANGE_DIAMETER = 220;
  static final int BOLT_LENGTH = 70;
  static final int HEAD_HEIGHT = 10;
  static final int FLANGE_THICKNESS = 20;
  static final int GASKET_THICKNESS = 2;
  static final int WASHER_THICKNESS = 3;
  static final int NUT_HEIGHT = 13;
  static final int HOLES = 8;
  static final int BOLT_CIRCLE = 180;

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private JointCatalogue() {}

  static void install(JdbcClient jdbc) {
    material(jdbc, "STEEL", "Carbon steel", "#73808D", 0.85, 0.53);
    material(jdbc, "ZINC", "Zinc-plated steel", "#BAC4CE", 0.8, 0.34);
    material(jdbc, "EPDM", "EPDM rubber", "#343538", 0.0, 0.85);

    category(jdbc, "FLANGE", "Flanges", "boreDiameterMm", "Bore diameter");
    category(jdbc, "GASKET", "Gaskets", "innerDiameterMm", "Inner diameter");
    category(jdbc, "WASHER", "Washers", "innerDiameterMm", "Inner diameter");
    category(jdbc, "FASTENER", "Fasteners", "threadPitchMm", "Thread pitch");

    definition(
        jdbc,
        "FL-DN100",
        "Flange DN100",
        "FLANGE",
        "STEEL",
        FLANGE_DIAMETER,
        FLANGE_DIAMETER,
        FLANGE_THICKNESS,
        4.3,
        "flange",
        Map.of(
            "outerDiameterMm",
            FLANGE_DIAMETER,
            "boreDiameterMm",
            107,
            "thicknessMm",
            FLANGE_THICKNESS,
            "boltCircleDiameterMm",
            BOLT_CIRCLE,
            "boltHoleCount",
            HOLES,
            "boltHoleDiameterMm",
            18),
        Map.of("boreDiameterMm", 107));
    definition(
        jdbc,
        "G-DN100",
        "Ring gasket DN100",
        "GASKET",
        "EPDM",
        162,
        162,
        GASKET_THICKNESS,
        0.024,
        "gasket",
        Map.of("innerDiameterMm", 115, "outerDiameterMm", 162, "thicknessMm", GASKET_THICKNESS),
        Map.of("innerDiameterMm", 115));
    definition(
        jdbc,
        "W-17",
        "Plain washer 17 mm",
        "WASHER",
        "ZINC",
        30,
        30,
        WASHER_THICKNESS,
        0.0113,
        "washer",
        Map.of("innerDiameterMm", 17, "outerDiameterMm", 30, "thicknessMm", WASHER_THICKNESS),
        Map.of("innerDiameterMm", 17));

    // Hex corners span X. The opposing flat faces span Z.
    int flats = 24;
    double corners = 2 * flats / StrictMath.sqrt(3);
    definition(
        jdbc,
        "HB-M16",
        "Hex bolt M16",
        "FASTENER",
        "ZINC",
        corners,
        flats,
        BOLT_LENGTH + HEAD_HEIGHT,
        0.145,
        "hex-bolt",
        Map.of(
            "threadDiameterMm",
            16,
            "lengthMm",
            BOLT_LENGTH,
            "threadLengthMm",
            44,
            "pitchMm",
            2,
            "headAcrossFlatsMm",
            flats,
            "headHeightMm",
            HEAD_HEIGHT),
        Map.of("threadPitchMm", 2));
    definition(
        jdbc,
        "HN-M16",
        "Hex nut M16",
        "FASTENER",
        "ZINC",
        corners,
        flats,
        NUT_HEIGHT,
        0.031,
        "hex-nut",
        Map.of(
            "threadDiameterMm", 16, "heightMm", NUT_HEIGHT, "acrossFlatsMm", flats, "pitchMm", 2),
        Map.of("threadPitchMm", 2));
  }

  private static void material(
      JdbcClient jdbc,
      String code,
      String name,
      String colour,
      double metalness,
      double roughness) {
    jdbc.sql(
            """
            INSERT INTO material (id, code, name, base_colour, metalness, roughness)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO NOTHING
            """)
        .params(id("material", code), code, name, colour, metalness, roughness)
        .update();
  }

  private static void category(
      JdbcClient jdbc, String code, String name, String key, String label) {
    var schema =
        Map.of(
            "type",
            "object",
            "required",
            java.util.List.of(key),
            "additionalProperties",
            false,
            "properties",
            Map.of(key, Map.of("type", "number", "exclusiveMinimum", 0)));
    var metadata = Map.of(key, Map.of("label", label, "unit", "mm"));
    jdbc.sql(
            """
            INSERT INTO part_category (id, code, name, property_schema, property_metadata)
            VALUES (?, ?, ?, ?::jsonb, ?::jsonb)
            ON CONFLICT (id) DO NOTHING
            """)
        .params(
            id("category", code),
            code,
            name,
            JSON.writeValueAsString(schema),
            JSON.writeValueAsString(metadata))
        .update();
  }

  private static void definition(
      JdbcClient jdbc,
      String code,
      String name,
      String category,
      String material,
      double length,
      double width,
      double height,
      double weight,
      String generator,
      Map<String, Integer> parameters,
      Map<String, Integer> properties) {
    jdbc.sql("INSERT INTO geometry_generator (name, version) VALUES (?, 1) ON CONFLICT DO NOTHING")
        .param(generator)
        .update();
    jdbc.sql(
            """
            INSERT INTO part_definition
                (id, code, name, category_id, material_id, length_mm, width_mm, height_mm, weight_kg,
                 geometry_type, geometry_generator, geometry_version, geometry_parameters,
                 specific_properties, default_failure_percent, default_failure_period)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'GENERATED', ?, 1, ?::jsonb, ?::jsonb, 0.2, 'YEAR')
            ON CONFLICT (id) DO NOTHING
            """)
        .params(
            id("definition", code),
            code,
            name,
            id("category", category),
            id("material", material),
            length,
            width,
            height,
            weight,
            generator,
            JSON.writeValueAsString(parameters),
            JSON.writeValueAsString(properties))
        .update();
  }
}
