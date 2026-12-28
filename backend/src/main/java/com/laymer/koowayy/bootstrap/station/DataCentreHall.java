package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Locale;

/**
 * One of ten identical halls, 29 × 52 m. All dimensions are fictional. Local origin in the middle
 * of the hall at ground level, with the open end towards +Z. The roof and parts of the walls are
 * left out to show the interior.
 */
final class DataCentreHall {
  /** Structural frames follow the pitch of the aisles, 6.4 m along Z. */
  static final int BAY = 6400, BAYS = 8, FRONT = BAY * BAYS / 2;

  static final int AISLES = 5;

  /** Upper sides of the foundation and of the raised floor. */
  static final int BASE = 300, FLOOR = 900;

  /** Half the width of the building, of the raised floor and of the open middle. */
  static final int HALF_WIDTH = 14500, FLOOR_EDGE = 9300, INNER_COLUMN = 9700, OUTER_COLUMN = 14200;

  /** Underside and upper side of the roof above the cooling galleries. */
  static final int EAVES = 9000, ROOF = 9180;

  /** The server room ends here. Power and network equipment occupy the bays behind it. */
  static final int PARTITION = FRONT - AISLES * BAY;

  private DataCentreHall() {}

  static String code(int number) {
    return String.format(Locale.ROOT, "DC-H%02d", number);
  }

  static void install(Station s, String parent, int number, Pose pose) {
    String code = code(number);
    s.assembly(parent, code, "Data hall " + number, "GROUP", pose);
    DataCentreShell.install(s, code);
    for (int i = 1; i <= AISLES; i++) {
      String aisle = code + "-A" + i;
      s.assembly(code, aisle, "Hot aisle " + i, "AISLE", at(0, FLOOR, aisleCentre(i)));
      DataCentreAisle.install(s, aisle);
    }
    DataCentreCooling.install(s, code);
    DataCentrePower.install(s, code);
  }

  /** Aisles count from the open end. */
  static int aisleCentre(int number) {
    return FRONT - BAY / 2 - (number - 1) * BAY;
  }
}
