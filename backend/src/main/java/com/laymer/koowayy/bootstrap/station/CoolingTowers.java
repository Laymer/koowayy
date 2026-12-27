package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class CoolingTowers {
  private CoolingTowers() {}

  static void install(Station s) {
    tower(s, "CT-601", -17000);
    tower(s, "CT-602", 5000);
  }

  private static void tower(Station s, String code, int x) {
    s.assembly(TOWERS, code, "Natural-draft cooling tower " + code, "TOWER", at(x, 0, -22500));
    s.part(
        code,
        "BASIN",
        cover("BASIN", "Collection basin", "CONCRETE", 16600, 600),
        new Pose(0, 600, 0, 180, 0, 0));
    s.part(
        code,
        "SILL",
        course("SILL", "Perimeter footing", "CONCRETE", 16000, 16000, 600, 1100, 360),
        Pose.ORIGIN);
    for (int i = 0; i < 36; i++) {
      String pier = code + "-PIER-" + (i + 1);
      s.assembly(
          code, pier, "Intake support " + (i + 1), "SUPPORT", new Pose(0, 600, 0, 0, i * 10, 0));
      s.part(pier, "FOOTING", slab(760, 300, 700), at(0, 0, 7450));
      Equipment.mountingPlate(s, pier, "BASE", 0, 300, 7450, 680, 600, 40, 580, 510, 260);
      s.part(
          pier,
          "LEG",
          box("CT-COLUMN", "Intake column", "FRAME", 300, 2060, 360),
          at(0, 340, 7450));
    }
    s.part(
        code,
        "RING",
        course("CT-RING", "Tower base ring", "CONCRETE", 15500, 15500, 400, 630, 360),
        at(0, 3000, 0));
    int diameter = 15000;
    // Constant-height casting lifts approximate a smooth waist with a flared lip.
    for (int i = 1; i <= 28; i++) {
      double offset = (i - 21) / 21.0;
      int next = (int) Math.round(9000 * StrictMath.sqrt(1 + 16 * offset * offset / 9));
      s.part(
          code,
          "LIFT-" + i,
          course("CT-LIFT-" + i, "Shell lift " + i, "CONCRETE", diameter, next, 900, 175, 360),
          at(0, 3400 + (i - 1) * 900, 0));
      diameter = next;
    }
    s.part(
        code,
        "LIP",
        course("CT-LIP", "Rim beam", "FRAME", diameter + 160, diameter + 160, 300, 335, 360),
        at(0, 28600, 0));
  }
}
