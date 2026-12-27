package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.HarborParts.*;

/** Public facilities, substations, street furniture and small neighbourhood parks. */
final class HarborServices {
  private HarborServices() {}

  static void street(HarborParts p, String block, int number) {
    // The block slab reaches 0.4 m. Keep each anchor entirely within it.
    for (int side : new int[] {-1, 1}) {
      String tag = "LAMP-" + side;
      int x = 39 * side;
      p.mount(block, tag, x, .4, 39);
      p.detail(block, tag + "-POST", "Street lamp post", STEEL, x, .44, 39, .2, 7, .2);
      p.detail(block, tag + "-HEAD", "Road light", WINDOW, x, 7.44, 40.4, .7, .25, 3);
      for (int mark = 0; mark < (number >= 7 ? 4 : 8); mark++) {
        p.detail(
            block,
            "ZEBRA-" + side + "-" + mark,
            "Crosswalk stripe",
            STONE,
            side * 39,
            .002,
            43 + mark * 2,
            4,
            .02,
            .72);
      }
    }
    for (int i = -3; i <= 3; i++)
      p.detail(block, "DASH-" + i, "Lane divider", STONE, 10 * i, .002, 50, 5, .02, .20);
    if (number % 3 == 0) {
      p.major(block, "BUS", "Electric bus", "GUARD", 4, 0, 45, 11, 3, 2.6);
      p.detail(block, "BUS-CAB", "Driver windscreen", SLATE, 9.54, 1.3, 45, .08, 1.4, 2.5);
      for (int i = 0; i < 6; i++)
        p.detail(
            block, "BUS-GLASS-" + i, "Bus window", GLASS, i * 1.6 - .6, 1.3, 46.34, 1.4, 1.4, .08);
    }
  }

  static void park(HarborParts p, String block, int x, int z, int size) {
    String id = block + "-G" + x + "-" + z;
    p.assembly(block, id, "Public gardens", "PARK", x, .4, z);
    p.major(id, "GRASS", "Lawn", LAWN, 0, 0, 0, size, .2, size);
    p.major(id, "PATH", "Garden walk", STONE, 0, .2, 0, 3, .12, size);
    int radius = size / 2 - 6;
    for (int side : new int[] {-1, 1}) {
      for (int n = -1; n <= 1; n++) {
        String tag = "TREE-" + side + "-" + n;
        p.major(
            id, tag + "-TRUNK", "Tree trunk", BRICK, side * radius, .2, n * radius, 1.2, 4, 1.2);
        p.major(
            id,
            tag + "-CROWN",
            "Tree canopy",
            n == 0 ? "RETURN" : LAWN,
            side * radius,
            4.2,
            n * radius,
            8,
            7,
            8);
      }
      p.detail(id, "SEAT-" + side, "Park bench", COPPER, side * 2.7, .65, 0, .6, .1, 3);
      p.detail(id, "BACK-" + side, "Park bench back", COPPER, side * 3, .75, 0, .12, .65, 3);
      for (int end : new int[] {-1, 1})
        p.detail(
            id,
            "LEG-" + side + "-" + end,
            "Bench support",
            STEEL,
            side * 2.7,
            .2,
            end * 1.2,
            .5,
            .45,
            .12);
    }
  }

  static void substation(HarborParts p, String district) {
    String id = district + "-SUB";
    p.assembly(district, id, "District substation", "SUBSTATION", 120, .4, 120);
    p.major(id, "PAD", "Substation foundation", STONE, 0, 0, 0, 36, .4, 36);
    p.major(id, "HOUSE", "Switchgear room", BRICK, 0, .4, -11, 32, 8, 10);
    p.major(id, "ROOF", "Switchgear room roof", STEEL, 0, 8.4, -11, 33, .6, 11);
    for (int i = -1; i <= 1; i++) {
      String tag = "TX-" + i;
      int x = i * 10;
      p.major(id, tag, "Transformer tank", GLASS, x, .4, 0, 5, 4, 6);
      for (int side : new int[] {-1, 1}) {
        for (int fin = 0; fin < 12; fin++)
          p.detail(
              id,
              tag + "-FIN-" + side + "-" + fin,
              "Cooling fin",
              STEEL,
              x + 3 * side,
              .7,
              fin * .46 - 2.53,
              1,
              3.3,
              .12);
      }
      for (int phase = -1; phase <= 1; phase++) {
        p.detail(
            id,
            tag + "-POST-" + phase,
            "Terminal post",
            COPPER,
            x + phase * 1.6,
            4.4,
            0,
            .42,
            3,
            .42);
        for (int j = 0; j < 7; j++)
          p.detail(
              id,
              tag + "-SHED-" + phase + "-" + j,
              "Insulator skirt",
              STONE,
              x + phase * 1.6,
              4.7 + .35 * j,
              0,
              .75,
              .14,
              .75);
      }
    }
    for (int i = -2; i <= 2; i++) {
      int x = i * 6;
      String tag = i == 0 ? "MOUNT" : "AUX-" + i;
      p.mount(id, tag, x, .4, 10);
      p.detail(id, tag + "-BASE", "Switch post", STEEL, x, .44, 10, .4, 1, .4);
      p.detail(id, tag + "-PANEL", "Switch cabinet", COPPER, x, 1.44, 10, 2, 2, .8);
      p.detail(id, tag + "-METER", "Panel meter", WINDOW, x, 2.5, 10.43, 1, .5, .06);
    }
  }

  static int campus(HarborParts p, String block, HarborCity.District district) {
    String sector = district.sector();
    String name =
        switch (sector) {
          case "health" -> "Mercy General Hospital";
          case "education" -> "Harbor School of Design";
          case "transport" -> "Electric bus depot";
          case "civic" -> "Metropolitan City Hall";
          case "industry" -> "Freight terminal";
          case "utilities" -> "Water treatment works";
          default -> "City museum";
        };
    String id = block + "-CAMPUS";
    p.assembly(block, id, name, "CAMPUS", 0, .4, 0);
    boolean hospital = sector.equals("health");
    int h = hospital ? 44 : sector.equals("civic") ? 32 : 16;
    String wall = sector.equals("education") ? BRICK : STONE;
    p.major(id, "MAIN", name, wall, 0, 0, 0, 64, h, 44);
    p.major(id, "ROOF", "Public building roof", STEEL, 0, h, 0, 65, 1, 45);
    for (int row = 0; row < h / 4; row++) {
      for (int column = -7; column <= 7; column++) {
        if (row < 2 && Math.abs(column) <= 1) continue;
        p.detail(
            id,
            "W" + row + "-" + column,
            "Public building window",
            GLASS,
            column * 4,
            row * 4 + 1,
            22.1,
            3,
            2.4,
            .2);
      }
    }
    p.major(id, "PORCH", "Entrance portico", COPPER, 0, 8, 26, 20, 1, 8);
    for (int i = -2; i <= 2; i++)
      p.major(id, "PIER-" + i, "Portico column", STONE, i * 4, 0, 28, 1.4, 8, 1.4);
    if (hospital) {
      p.major(id, "CROSS", "Hospital emblem", "SUPPLY", 0, h + 1, 0, 5, 1, 19);
      for (int side : new int[] {-1, 1})
        p.major(id, "CROSS-" + side, "Hospital emblem arm", "SUPPLY", side * 6, h + 1, 0, 7, 1, 5);
    }
    if (sector.equals("civic") || sector.equals("leisure")) {
      p.shell(id, "ROTUNDA", "ROTUNDA", "Rotunda", STONE, 0, h + 1, 0, 30, 30, 8);
      p.shell(id, "DOME", "DOME", "Copper dome", COPPER, 0, h + 9, 0, 30, 7, 13);
      p.shell(id, "LANTERN", "LANTERN", "Roof lantern", STONE, 0, h + 22, 0, 7, 2, 6);
      return h + 28;
    }
    if (sector.equals("utilities") || sector.equals("industry")) {
      for (int side : new int[] {-1, 1}) {
        p.shell(
            id, "STACK-" + side, "FLUE", "Exhaust stack", BRICK, side * 19, h + 1, -6, 7, 5, 28);
        p.shell(id, "CAP-" + side, "CAP", "Flue cap", STONE, side * 19, h + 29, -6, 5, 5, 4);
      }
      return h + 33;
    }
    if (sector.equals("transport")) {
      for (int i = -4; i <= 4; i++) {
        String tag = "CHARGE-" + i;
        int x = i * 8;
        p.mount(id, tag, x, 0, -24);
        p.detail(id, tag + "-UNIT", "EV charge point", GLASS, x, .04, -24, .5, 2, .5);
        p.detail(id, tag + "-DISPLAY", "Charger display", WINDOW, x, 1.3, -24.28, .4, .35, .06);
        p.major(id, "BUS-" + i, "Electric bus", i % 2 == 0 ? "GUARD" : COPPER, x, 0, -32, 3, 3, 12);
        p.detail(id, "CAB-" + i, "Driver windscreen", SLATE, x, 1, -25.9, 2.8, 1.8, .2);
      }
    }
    return h + (hospital ? 2 : 1);
  }
}
