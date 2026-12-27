package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;

/**
 * Valve test hall. Generate one independent row or tile at a time, all sharing a single catalogue.
 */
final class StressStation {
  static final int ROWS = 10;
  private static final int GRID = 10;
  static final int TILES = GRID * GRID;
  static final int PARTS_PER_ROOT = 10_000;
  private static final int TILE_PITCH = 20_000;
  private static final int BAYS = 25;
  private static final int PITCH = 3600;
  private static final int AXIS = 500;
  private static final Stock SADDLE = Pipework.saddle(AXIS);

  private StressStation() {}

  static Station row(int index) {
    return block(
        Layout.tag("ROW", index + 1),
        "Valve test row " + (index + 1),
        at(0, 0, (index - (ROWS - 1) / 2.0) * PITCH),
        BAYS);
  }

  static Station tile(int index) {
    double centre = (GRID - 1) / 2.0;
    return block(
        Layout.tag("TILE", index + 1),
        "Valve test tile " + (index + 1),
        at((index % GRID - centre) * TILE_PITCH, 0, (index / GRID - centre) * TILE_PITCH),
        5);
  }

  // The original row is 25 × 1. Each million-part tile is a 5 × 5 bay grid.
  private static Station block(String code, String name, Pose origin, int columns) {
    var s = new Station();
    s.assembly(null, code, name, "SYSTEM", origin);
    for (int i = 0; i < BAYS; i++) {
      String bay = Layout.tag(code + "-BAY", i + 1);
      int x = (i % columns - columns / 2) * PITCH;
      int z = (i / columns - (BAYS / columns) / 2) * PITCH;
      s.assembly(code, bay, "DN100 test bay " + (i + 1), "TEST_BAY", at(x, 0, z));
      for (int j = 0; j < 5; j++) {
        String line = bay + "-L" + (j + 1);
        s.assembly(bay, line, "Valve test line " + (j + 1), "TEST_LINE", at(0, 0, (j - 2) * 600));
        line(s, line, j % 2 == 0 ? "SUPPLY" : "RETURN");
      }
    }
    return s;
  }

  // 72 parts in the valve group plus two supported elbows and two flanged risers.
  private static void line(Station s, String line, String material) {
    Valves.inline(s, line, line + "-V", at(-1200, AXIS, 0), at(1200, AXIS, 0), material, 1);
    for (int side : new int[] {-1, 1}) {
      String end = side < 0 ? "IN" : "OUT";
      s.part(line, end + "-SADDLE", SADDLE, at(side * 700, 0, 0));
      // Both bends turn upward, leaving bare connections for the vertical spools.
      Valves.elbow(
          s,
          line,
          end + "-BEND",
          new Pose(side * 1200, AXIS, 0, side > 0 ? 180 : 0, 0, -side * 90),
          material);
      Pipework.run(
          s,
          line,
          line + "-" + end,
          material,
          at(side * 1350, AXIS + 150, 0),
          at(side * 1350, 1150, 0),
          1,
          false,
          true,
          0);
    }
  }
}
