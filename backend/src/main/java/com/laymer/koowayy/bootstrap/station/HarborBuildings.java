package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.HarborParts.*;

import java.util.List;
import java.util.Map;

/** Four building plots share a raised pavement, set back from the sixteen-metre avenues. */
final class HarborBuildings {
  private static final String[] WALLS = {GLASS, STEEL, STONE, SLATE, GLASS, "FRAME", COPPER, STONE};
  private static final int[] HEIGHTS = {16, 24, 32, 16, 48, 20, 40, 32, 56, 28, 40, 24};

  private HarborBuildings() {}

  static int install(
      HarborParts p,
      HarborCity.District district,
      int index,
      int x,
      int z,
      List<List<Double>> windows,
      List<List<Double>> skyline) {
    String code = district.code();
    String sector = district.sector();
    String streets = code + "-STREETS";
    p.assembly(code, streets, "Streets and crossings", "STREETS", 0, 0, 0);
    p.major(streets, "ROAD", "Road surface", ROAD, 0, -5, 0, 300, 5, 300);
    HarborServices.substation(p, code);
    int first = skyline.size();
    for (int block = 1; block <= 9; block++) {
      int bx = ((block - 1) % 3 - 1) * 100, bz = ((block - 1) / 3 - 1) * 100;
      String id = code + "-B" + block;
      p.assembly(code, id, district.name() + " block " + block, "BLOCK", bx, 0, bz);
      p.major(id, "PAVEMENT", "Raised pavement", "CONCRETE", 0, 0, 0, 84, .4, 84);
      HarborServices.street(p, id, block);
      boolean park =
          sector.equals("leisure") && block != 5 && block != 9
              || (block == 2 || block == 4) && (block + index) % 3 == 0;
      if (park) {
        HarborServices.park(p, id, 0, 0, 76);
        continue;
      }
      if (block == 5 && !sector.equals("commercial") && !sector.equals("residential")) {
        int height = HarborServices.campus(p, id, district);
        skyline.add(List.of((double) x + bx, (double) z + bz, height + .4, 64., 44.));
        continue;
      }
      for (int plot = 1; plot <= 4; plot++) {
        if (block == 9 && plot == 4) continue; // District transformer court.
        int px = plot % 2 == 1 ? -20 : 20, pz = plot <= 2 ? -20 : 20;
        int key = Math.floorMod(index * 199 + block * 53 + plot * 17 + block * plot * 7, 997);
        String unit = id + "-T" + plot;
        double wx = x + bx + px, wz = z + bz + pz;
        if (key % 13 == 0 && block != 5) {
          HarborServices.park(p, id, px, pz, 36);
        } else if ((sector.equals("residential") || sector.equals("leisure") || index >= 12)
            && key % 4 != 0) {
          for (int side : new int[] {-1, 1}) {
            double roof = terrace(p, id, unit + (side == 1 ? "E" : "W"), px + side * 8, pz, key);
            skyline.add(List.of(wx + side * 8, wz, roof + .4, 15., 29.));
          }
        } else if (sector.equals("industry")
            || sector.equals("utilities")
            || (sector.equals("transport") && key % 3 != 0)) {
          double roof = workshop(p, id, unit, px, pz, key);
          skyline.add(List.of(wx, wz, roof + .4, 35., 34.));
        } else {
          int floors =
              sector.equals("commercial") ? HEIGHTS[key % HEIGHTS.length] : 8 + 4 * (key % 4);
          if (block >= 7) floors = Math.min(floors, 16);
          if (block == 5 && plot == 1) {
            floors =
                switch (code) {
                  case "D09" -> 88;
                  case "D10" -> 72;
                  case "D08" -> 64;
                  default -> floors;
                };
          }
          double roof = tower(p, id, unit, px, pz, key, floors);
          skyline.add(List.of(wx, wz, roof + .4, 32., 32.));
          if (windows.size() < 280 || block == 5) {
            windows.add(HarborCity.point(wx + 5, 10.4, wz + 16.3));
            if (floors >= 32) windows.add(HarborCity.point(wx - 4, 38.4, wz + 16.3));
          }
        }
      }
    }
    return skyline.size() - first;
  }

  /** Eight-storey curtain wall sections. Taper the highest sections into a terraced crown. */
  private static double tower(
      HarborParts p, String block, String id, int x, int z, int key, int floors) {
    boolean crown = id.equals("D09-B5-T1");
    String face = crown ? SLATE : WALLS[key % WALLS.length];
    String trim = face.equals(STONE) ? STEEL : STONE;
    p.assembly(block, id, crown ? "Crown Exchange" : "High-rise building", "TOWER", x, .4, z);
    p.site.properties(id, Map.of("floors", floors, "use", floors > 20 ? "Offices" : "Mixed use"));
    p.major(id, "LOBBY", "Entrance podium", trim, 0, 0, 0, 36, 8, 36);
    p.detail(id, "CANOPY", "Entrance canopy", COPPER, 0, 5, 19, 12, .45, 2);
    p.detail(id, "ENTRY", "Glazed entry", GLASS, 0, 0, 18.1, 10, 5, .2);
    for (int n = -2; n <= 2; n++)
      p.detail(id, "DOOR-" + n, "Entrance mullion", STEEL, 2 * n, 0, 18.25, .12, 5, .1);
    int width = 32;
    for (int group = 0; group < floors; group += 8) {
      int count = Math.min(8, floors - group), y = 8 + 4 * group;
      if (group >= 16 && group >= floors - 24) width -= 4;
      int r = width / 2;
      String section = "F" + (group + 1);
      p.major(id, section, "Curtain wall", face, 0, y, 0, width, 4 * count - .9, width);
      p.major(
          id,
          section + "-BELT",
          "Cornice belt",
          trim,
          0,
          y + 4 * count - .9,
          0,
          width + 1,
          .9,
          width + 1);
      for (int row = 0; row < count; row++) {
        int floor = group + row + 1;
        double level = y + 4 * row + .45;
        for (int side : new int[] {-1, 1}) {
          String glass =
              (floor + key + side) % 7 == 0 ? WINDOW : face.equals(GLASS) ? SLATE : GLASS;
          p.detail(
              id,
              "W" + floor + "-Z" + side,
              "Window band",
              glass,
              0,
              level,
              side * (r + .1),
              width - 1.6,
              2.4,
              .2);
          p.detail(
              id,
              "W" + floor + "-X" + side,
              "Window band",
              glass,
              side * (r + .1),
              level,
              0,
              .2,
              2.4,
              width - 1.6);
        }
      }
      for (int side : new int[] {-1, 1}) {
        for (int pier = -1; pier <= 1; pier++) {
          double offset = pier * width * .25;
          p.detail(
              id,
              section + "-FIN-Z" + side + "-" + pier,
              "Curtain wall fin",
              trim,
              offset,
              y,
              side * (r + .28),
              .28,
              4 * count - .9,
              .16);
          p.detail(
              id,
              section + "-FIN-X" + side + "-" + pier,
              "Curtain wall fin",
              trim,
              side * (r + .28),
              y,
              offset,
              .16,
              4 * count - .9,
              .28);
        }
      }
    }
    int roof = 8 + floors * 4;
    p.major(id, "PLANT", "Roof equipment room", STEEL, 0, roof, 0, 14, 5, 14);
    for (int side : new int[] {-1, 1}) {
      p.detail(id, "VENT-" + side, "Ventilator housing", "ZINC", side * 4, roof + 5, 0, 4, 1.4, 8);
      for (int n = 0; n < 12; n++)
        p.detail(
            id,
            "LOUVER-" + side + "-" + n,
            "Roof louver",
            SLATE,
            side * 4,
            roof + 6.4,
            n * .6 - 3.3,
            3.8,
            .12,
            .32);
    }
    if (floors >= 48) {
      p.major(id, "CROWN", "Architectural crown", COPPER, 0, roof + 5, 0, 3.8, 12, 8);
      p.shell(
          id,
          "SPIRE",
          crown ? "CROWN-SPIRE" : "SPIRE",
          "Landmark spire",
          STONE,
          0,
          roof + 17,
          0,
          3.6,
          .4,
          crown ? 53 : 29);
      p.major(id, "BEACON", "Aviation light", "GUARD", 0, roof + (crown ? 70 : 46), 0, .8, 1, .8);
      return roof + (crown ? 71 : 47);
    }
    return roof + 6.52;
  }

  private static double terrace(HarborParts p, String block, String id, int x, int z, int key) {
    p.assembly(block, id, "Brownstone row house", "RESIDENCE", x, .4, z);
    int floors = 3 + key % 3;
    int height = floors * 4;
    p.major(id, "HOUSE", "Row house", key % 5 == 0 ? STONE : BRICK, 0, 0, 0, 15, height, 29);
    p.major(id, "ROOF", "Flat roof", SLATE, 0, height, 0, 15.6, .8, 29.8);
    p.major(id, "STACK", "Chimney", BRICK, -5, height + .8, -8, 1.7, 2, 2);
    for (int row = 0; row < floors; row++) {
      for (int column = -2; column <= 2; column++) {
        for (int side : new int[] {-1, 1}) {
          if (row == 0 && column == 0 && side == 1) continue;
          String finish = Math.floorMod(key + row * 2 + column + side, 5) == 0 ? WINDOW : GLASS;
          String tag = "W" + row + "-" + column + "-" + side;
          p.detail(
              id, tag, "Sash window", finish, column * 2.7, row * 4 + 1, side * 14.6, 1.7, 2.3, .2);
          p.detail(
              id,
              tag + "-SILL",
              "Stone sill",
              STONE,
              column * 2.7,
              row * 4 + .8,
              side * 14.72,
              2.1,
              .2,
              .44);
        }
      }
    }
    p.detail(id, "DOOR", "Front door", COPPER, 0, .8, 14.6, 1.7, 2.6, .2);
    for (int i = 1; i <= 4; i++)
      p.detail(id, "STEP-" + i, "Brownstone step", STONE, 0, 0, 16.3 - .4 * i, 2.5, .2 * i, .4);
    return height + 2.8;
  }

  private static double workshop(HarborParts p, String block, String id, int x, int z, int key) {
    p.assembly(block, id, "Harbor workshop", "WORKSHOP", x, .4, z);
    int height = 9 + key % 3 * 3;
    p.major(id, "SHED", "Workshop hall", key % 2 == 0 ? BRICK : STEEL, 0, 0, 0, 35, height, 34);
    p.major(id, "ROOF", "Workshop roof", STONE, 0, height, 0, 36, .7, 35);
    for (int i = -2; i <= 2; i++) {
      p.major(id, "LIGHT-" + i, "Roof light", GLASS, i * 6, height + .7, 0, 3, 1, 25);
      p.detail(id, "BAY-" + i, "Loading door", SLATE, i * 6, 0, 17.1, 4, 6, .2);
      for (int j = 0; j < 7; j++)
        p.detail(
            id,
            "SLAT-" + i + "-" + j,
            "Shutter slat",
            STEEL,
            i * 6,
            .5 + j * .8,
            17.23,
            4,
            .1,
            .06);
      for (int side : new int[] {-1, 1})
        p.detail(
            id,
            "WINDOW-" + i + "-" + side,
            "Workshop glazing",
            GLASS,
            side * 17.6,
            height - 4,
            i * 6,
            .2,
            2.5,
            4);
    }
    return height + 1.7;
  }
}
