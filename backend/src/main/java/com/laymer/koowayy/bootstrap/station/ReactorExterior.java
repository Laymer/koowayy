package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class ReactorExterior {
  private ReactorExterior() {}

  static void install(Station s) {
    String code = "RV-201";
    s.assembly(VESSEL, code, "Reactor vessel exterior", "VESSEL", Pose.ORIGIN);
    s.part(
        code,
        "PLINTH",
        cover("PLINTH", "Vessel support plinth", "CONCRETE", 6200, 600),
        Pose.ORIGIN);
    s.part(
        code,
        "SKIRT",
        course("SKIRT", "Support skirt", "FRAME", 5000, 4200, 1600, 180, 360),
        at(0, 600, 0));
    s.part(
        code,
        "BODY",
        course("RV", "Vessel shell", "SS316L", 4200, 4200, 7200, 180, 360),
        at(0, 2200, 0));
    s.part(code, "BOTTOM", cover("LOWER", "Lower shield", "IRON", 4200, 300), at(0, 1900, 0));
    s.part(
        code,
        "COLLAR",
        course("COLLAR", "Closure collar", "IRON", 4600, 4600, 350, 380, 360),
        at(0, 9400, 0));
    s.part(code, "HEAD", cover("HEAD", "Removable head cover", "FRAME", 4550, 400), at(0, 9750, 0));
    s.part(code, "CAP", cover("TOP", "Top inspection cover", "SS316L", 1800, 380), at(0, 10150, 0));
    for (int i = 0; i < 16; i++) {
      String leg = "RV-SUPPORT-" + (i + 1);
      s.assembly(
          code, leg, "Mounting bracket " + (i + 1), "SUPPORT", new Pose(0, 600, 0, 0, 22.5 * i, 0));
      Equipment.mountingPlate(s, leg, "BASE", 0, 0, 2750, 420, 420, 30, 340, 340, 210);
      s.part(leg, "RIB", box("RV-RIB", "Support rib", "FRAME", 170, 1570, 200), at(0, 30, 2710));
      s.part(
          leg, "SHOE", box("RV-SHOE", "Support shoe", "FRAME", 300, 260, 710), at(0, 1600, 2455));
    }
  }
}
