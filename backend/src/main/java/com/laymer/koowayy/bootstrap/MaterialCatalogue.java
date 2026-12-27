package com.laymer.koowayy.bootstrap;

import org.springframework.jdbc.core.simple.JdbcClient;

/** Synthetic surface properties for the open-roof station. Painted surfaces are dielectric. */
public final class MaterialCatalogue {
  private MaterialCatalogue() {}

  public static void install(JdbcClient jdbc) {
    material(
        jdbc, "STEEL", "Carbon steel", "Unpainted pipe and flange stock.", "#73808D", 0.85, 0.53);
    material(
        jdbc, "ZINC", "Zinc-plated steel", "Corrosion-protected hardware.", "#BAC4CE", 0.8, 0.34);
    material(jdbc, "EPDM", "EPDM rubber", "Elastomer seals and gaskets.", "#343538", 0.0, 0.85);
    material(
        jdbc,
        "SS316L",
        "Stainless steel 316L",
        "Low-carbon corrosion-resistant alloy.",
        "#BFC4C8",
        0.9,
        0.4);
    material(jdbc, "BRONZE", "Bronze", "Cast impellers and valve trim.", "#B78D53", 0.86, 0.43);
    material(jdbc, "IRON", "Cast iron", "Uncoated equipment castings.", "#535C62", 0.72, 0.71);
    material(
        jdbc,
        "CONCRETE",
        "Reinforced concrete",
        "Equipment plinths and foundations.",
        "#ADA99F",
        0,
        0.95);
    material(
        jdbc, "FRAME", "Grey painted steel", "Structural columns and beams.", "#536877", 0, 0.61);
    material(
        jdbc, "GUARD", "Safety yellow steel", "Handrails and coupling guards.", "#E5AB24", 0, 0.48);
    material(jdbc, "PUMP", "Blue painted iron", "Pump and drive housings.", "#28618F", 0, 0.44);
    material(jdbc, "SUPPLY", "Red painted steel", "Supply lines and fittings.", "#AD4939", 0, 0.5);
    material(jdbc, "RETURN", "Teal painted steel", "Return lines and fittings.", "#277878", 0, 0.5);
  }

  /** The demo's city materials are only installed with the corresponding definitions. */
  public static void installCity(JdbcClient jdbc) {
    material(jdbc, "HC-WATER", "Harbor water", "River surface.", "#1B587A", 0.15, 0.28);
    material(
        jdbc,
        "HC-GLASS",
        "Architectural glass",
        "Reflective blue curtain wall.",
        "#4683A0",
        0.45,
        0.3);
    material(jdbc, "HC-LAWN", "Urban greenery", "Grass and tree canopy.", "#508358", 0, 0.95);
    material(jdbc, "HC-BRICK", "Fired brick", "Terracotta facade masonry.", "#AD5D47", 0, 0.84);
    material(jdbc, "HC-STONE", "Limestone", "Warm stone cladding.", "#C2AF90", 0, 0.78);
    material(jdbc, "HC-WINDOW", "Tinted glazing", "Window panels.", "#27435B", 0.55, 0.24);
    material(jdbc, "HC-COPPER", "Copper alloy", "Architectural trim.", "#B47C4D", 0.68, 0.4);
    material(jdbc, "HC-ROAD", "Asphalt", "Street surface.", "#343D48", 0, 0.94);
    material(jdbc, "HC-STEEL", "Structural steel", "Facade framing.", "#849CA9", 0.6, 0.46);
    material(jdbc, "HC-SLATE", "Slate cladding", "Dark cladding.", "#263747", 0, 0.6);
  }

  private static void material(
      JdbcClient jdbc,
      String code,
      String name,
      String description,
      String colour,
      double metalness,
      double roughness) {
    jdbc.sql(
            """
            INSERT INTO material (id, code, name, description, base_colour, metalness, roughness)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET description = EXCLUDED.description
            WHERE material.description = ''
            """)
        .params(SeedIds.id("material", code), code, name, description, colour, metalness, roughness)
        .update();
  }
}
