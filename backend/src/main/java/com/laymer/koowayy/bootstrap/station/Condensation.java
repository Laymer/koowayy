package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class Condensation {
  private Condensation() {}

  static void install(Station s) {
    CoolingWater.gallery(s, CONDENSER, "CP-501", "Condensate extraction", at(0, 0, -8500));
    for (int i = 0; i < 2; i++) {
      String code = "SC-" + (501 + i);
      s.assembly(
          CONDENSER,
          code,
          "Surface condenser " + (i + 1),
          "CONDENSER",
          at(-16200, 0, -4300 + i * 8000));
      s.part(
          code,
          "SHELL",
          course("CONDENSER", "Surface condenser barrel", "RETURN", 2350, 2350, 5100, 70, 360),
          new Pose(0, 1800, -2550, 90, 0, 0));
      for (int sign : new int[] {-1, 1}) {
        s.part(
            code,
            "END-" + sign,
            cover("WATERBOX", "Condenser water box", "FRAME", 2460, 380),
            new Pose(0, 1800, sign * 2550, 90 * sign, 0, 0));
        s.part(code, "BLOCK-" + sign, slab(2500, 625, 550), at(0, 0, sign * 1800));
      }
      for (int band = 0; band < 6; band++)
        s.part(
            code,
            "RIB-" + band,
            course("CONDENSER-RIB", "Condenser shell stiffener", "SS316L", 2440, 2440, 80, 45, 360),
            new Pose(0, 1800, -2400 + band * 940, 90, 0, 0));
    }
  }
}
