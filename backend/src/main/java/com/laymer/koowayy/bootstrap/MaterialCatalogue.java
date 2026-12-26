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
