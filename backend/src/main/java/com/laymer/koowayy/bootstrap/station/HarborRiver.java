package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.HarborParts.*;

/** Harbor intake, suspension bridges, commuter railway and ferry service. */
final class HarborRiver {
  private HarborRiver() {}

  static void install(HarborParts p) {
    String river = "INTAKE-CHANNEL";
    p.assembly("INTAKE", river, "East channel", "WATERFRONT", 0, 0, 0);
    p.major(river, "WATER", "Harbor water", WATER, 0, -5, 150, 1800, 2, 220);
    for (int bank : new int[] {-1, 1}) {
      p.major(river, "QUAY-" + bank, "Quay wall", STONE, 0, -3, 150 + 109 * bank, 1800, 3, 2);
      for (int i = -4; i <= 4; i++) {
        int x = i * 200 + 70;
        p.major(
            river,
            "PIER-" + bank + "-" + i,
            "Ferry pier",
            COPPER,
            x,
            -1,
            150 + 92 * bank,
            22,
            1,
            32);
        for (int side : new int[] {-1, 1})
          p.detail(
              river,
              "PILE-" + bank + "-" + i + "-" + side,
              "Pier pile",
              STEEL,
              x + side * 9,
              -3,
              150 + 80 * bank,
              1.5,
              4,
              1.5);
      }
    }
    for (int n = 0; n < 6; n++) {
      String id = "INTAKE-FERRY-" + (n + 1);
      p.assembly(
          "INTAKE",
          id,
          "Harbor ferry " + (n + 1),
          "FERRY",
          n * 300 - 745,
          -3,
          n % 2 == 0 ? 130 : 170);
      p.major(id, "HULL", "Ferry hull", SLATE, 0, 0, 0, 45, 2, 12);
      p.major(id, "DECK", "Passenger deck", STONE, 0, 2, 0, 35, 3, 10);
      p.major(id, "CABIN", "Wheelhouse", GLASS, 9, 5, 0, 9, 3, 8);
      p.major(id, "FUNNEL", "Exhaust funnel", COPPER, -10, 5, 0, 4, 5, 4);
      for (int i = -7; i <= 7; i++)
        p.detail(id, "WINDOW-" + i, "Ferry window", GLASS, i * 2, 3, 5.08, 1.6, 1.4, .16);
    }
    for (int crossing = 1; crossing <= 3; crossing++) {
      String id = "INTAKE-CROSS-" + crossing;
      p.assembly(
          "INTAKE",
          id,
          crossing == 3 ? "East channel railway" : "Suspension bridge " + crossing,
          "BRIDGE",
          (crossing - 2) * 600,
          0,
          0);
      if (crossing == 3) railway(p, id);
      else bridge(p, id);
    }
    String yard = "INTAKE-YARD";
    p.assembly("INTAKE", yard, "Grid receiving station", "SUBSTATION", -830, 0, 105);
    p.major(yard, "ISLAND", "Intake platform", STONE, 0, -3, -12, 88, 4, 72);
    p.major(yard, "ACCESS", "Service causeway", STEEL, 0, -.8, -55, 14, .8, 14);
    for (int i = -3; i <= 3; i++) {
      int x = i * 11;
      String code = "BANK-" + i;
      p.major(yard, code, "Intake switchgear", GLASS, x, 1, 0, 7, 7, 10);
      for (int j = -1; j <= 1; j++) {
        p.major(yard, code + "-POST-" + j, "Intake terminal", COPPER, x + 2 * j, 8, 0, .8, 4, .8);
        for (int n = 0; n < 9; n++)
          p.detail(
              yard,
              code + "-INS-" + j + "-" + n,
              "Terminal skirt",
              STONE,
              x + 2 * j,
              8.35 + n * .4,
              0,
              1.4,
              .16,
              1.4);
      }
      p.mount(yard, code + "-MOUNT", x, 1, -20);
      p.major(yard, code + "-MAST", "Collection mast", STEEL, x, 1.04, -20, .4, 14, .4);
    }
    p.major(yard, "BUS", "Collector bus", COPPER, 0, 15.04, -20, 68, .8, .8);
  }

  private static void bridge(HarborParts p, String id) {
    p.span(id, "NORTH", "Bridge ramp", STEEL, 0, -1, 42, 7, 80, 16, 2);
    p.major(id, "ROAD", "Bridge deck", STEEL, 0, 6, 150, 16, 2, 140);
    p.span(id, "SOUTH", "Bridge ramp", STEEL, 0, 7, 220, -1, 258, 16, 2);
    for (int tower : new int[] {100, 200}) {
      p.major(id, "FOOT-" + tower, "Bridge pier", STONE, 0, -3, tower, 30, 9, 12);
      for (int side : new int[] {-1, 1})
        p.major(
            id,
            "POST-" + tower + "-" + side,
            "Suspension tower",
            BRICK,
            side * 10,
            6,
            tower,
            4,
            56,
            6);
      for (int level : new int[] {24, 54})
        p.major(
            id, "BEAM-" + tower + "-" + level, "Tower crossbeam", BRICK, 0, level, tower, 16, 4, 5);
    }
    for (int side : new int[] {-1, 1}) {
      int x = side * 10;
      p.span(id, "BACK-" + side, "Anchor cable", COPPER, x, 1, 43, 62, 100, .9, .9);
      p.span(id, "FORE-" + side, "Anchor cable", COPPER, x, 62, 200, 1, 257, .9, .9);
      for (int i = -10; i < 10; i++) {
        double y = 17 + .45 * i * i;
        int z = 150 + 5 * i;
        String tag = "CABLE-" + side + "-" + i;
        p.span(
            id,
            tag,
            "Suspension cable",
            COPPER,
            x,
            y,
            z,
            17 + .45 * (i + 1) * (i + 1),
            z + 5,
            .9,
            .9);
        if (i > -10) {
          p.major(id, tag + "-ROD", "Suspender", STONE, x, 7, z, .45, y - 7, .45);
          p.major(id, tag + "-SEAT", "Deck outrigger", STEEL, side * 9, 6.5, z, 2.4, .5, .8);
        }
      }
      p.detail(id, "RAIL-" + side, "Guard rail", STONE, side * 7.7, 8, 150, .4, 1, 140);
    }
    for (int i = 0; i < 16; i++)
      p.detail(id, "DASH-" + i, "Bridge lane line", STONE, 0, 8.02, 90 + 8 * i, .2, .04, 4);
  }

  private static void railway(HarborParts p, String id) {
    p.major(id, "TRACK", "Elevated railway viaduct", STEEL, 0, 10, 0, 11, 2, 1120);
    for (int i = -13; i <= 13; i++) {
      double base = i >= 2 && i <= 6 ? -3 : 0;
      p.major(id, "PIER-" + i, "Rail viaduct pier", STONE, 0, base, 40 * i, 3, 10 - base, 3);
    }
    for (int line : new int[] {-1, 1}) {
      for (int side : new int[] {-1, 1})
        p.major(
            id,
            "LINE-" + line + "-" + side,
            "Running rail",
            SLATE,
            3 * line + .72 * side,
            12,
            0,
            .25,
            .3,
            1120);
      for (int i = 0; i < 6; i++) {
        String tag = "CAR-" + line + "-" + i;
        int z = line < 0 ? i * 21 + 85 : i * 21 - 240;
        p.major(
            id,
            tag,
            "Commuter rail car",
            line == 1 ? "GUARD" : STONE,
            3 * line,
            12.3,
            z,
            3.8,
            4,
            20);
        for (int j = -4; j <= 4; j++)
          p.detail(
              id,
              tag + "-WINDOW-" + j,
              "Rail window",
              GLASS,
              3 * line + 2,
              14,
              z + j * 2,
              .2,
              1.5,
              1.6);
      }
    }
  }
}
