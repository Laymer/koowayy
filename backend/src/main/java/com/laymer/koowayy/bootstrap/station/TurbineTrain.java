package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class TurbineTrain {
  private TurbineTrain() {}

  static void install(Station s) {
    String code = "TG-401";
    s.assembly(TURBINE, code, "Turbine and generator train", "TURBINE_TRAIN", at(-12500, 0, -1000));
    s.part(code, "BED", slab(25200, 800, 5400), at(12500, 0, 0));
    int x = 0;
    for (int i = 0; i < 4; i++) {
      int diameter = 2600 + i * 550;
      String stage = code + "-STAGE-" + (i + 1);
      s.assembly(code, stage, "Turbine casing " + (i + 1), "TURBINE", at(x, 0, 0));
      casing(s, stage, diameter, 3400, "RETURN");
      coupling(s, stage, 3400);
      x += 4400;
    }
    s.assembly(code, "GE-401", "Electrical generator", "GENERATOR", at(x, 0, 0));
    casing(s, "GE-401", 3600, 7200, "PUMP");
    for (int i = 0; i < 3; i++) {
      s.part(
          "GE-401",
          "BOX-" + i,
          box("GEN-BOX", "Generator terminal enclosure", "FRAME", 1750, 620, 1300),
          at(1500 + i * 2100, 5190, 0));
    }
  }

  private static Pose axial(int x) {
    return new Pose(x, 3500, 0, 0, 0, -90);
  }

  private static void casing(Station s, String code, int d, int length, String material) {
    int depth = length - 240;
    s.part(
        code,
        "CASE",
        course("CASE-" + d, "Machinery casing", material, d, d, depth, 120, 360),
        axial(120));
    var end = cover("CAP-" + d, "Bearing end cover", "FRAME", d, 120);
    s.part(code, "IN", end, new Pose(120, 3500, 0, 0, 0, 90));
    s.part(code, "OUT", end, axial(length - 120));
    for (int rib = 0; rib < 6; rib++) {
      s.part(
          code,
          "RIB-" + rib,
          course("BAND-" + d, "Casing stiffener", material, d + 140, d + 140, 80, 70, 360),
          axial(240 + rib * ((depth - 320) / 5)));
    }
    for (int x : new int[] {420, length - 420}) {
      s.part(code, "BLOCK-" + x, slab(660, 2700 - d / 2, 3600), at(x, 800, 0));
      for (int sign : new int[] {-1, 1}) {
        int z = sign * 1480;
        Equipment.mountingPlate(
            s, code, "FOOT-" + x + "-" + sign, x, 3500 - d / 2, z, 530, 530, 50, 440, 440, 210);
        s.part(
            code,
            "BRACE-" + x + "-" + sign,
            box("FOOT-" + d, "Casing foot", "FRAME", 290, d / 2 - 50, 280),
            at(x, 3550 - d / 2, z));
      }
    }
  }

  private static void coupling(Station s, String code, int x) {
    s.part(
        code,
        "SHAFT",
        course("SHAFT", "Coupling sleeve", "STEEL", 640, 640, 1000, 90, 360),
        axial(x));
    s.part(
        code,
        "GUARD",
        course("GUARD", "Coupling guard", "GUARD", 950, 950, 900, 20, 360),
        axial(x + 50));
    s.part(code, "SUPPORT", slab(500, 2225, 1100), at(x + 500, 800, 0));
  }
}
