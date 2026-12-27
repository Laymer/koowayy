package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class Containment {
  private Containment() {}

  static void install(Station s) {
    String code = "CTN-101";
    s.assembly(CONTAINMENT, code, "Cutaway containment", "BUILDING", Pose.ORIGIN);
    s.part(
        code,
        "RAFT",
        cover("RAFT", "Circular foundation cap", "CONCRETE", 20400, 600),
        at(0, -600, 0));
    // The open side is part of the exhibit, so the shell cannot obscure the machinery.
    for (int i = 0; i < 6; i++) {
      s.part(
          code,
          "WALL-" + (i + 1),
          course("WALL", "Containment wall course", "CONCRETE", 19200, 19200, 2000, 450, 180),
          at(0, i * 2000, 0));
    }
    s.part(
        code,
        "RING",
        course("RING", "Dome springing ring", "FRAME", 19500, 19500, 400, 600, 180),
        at(0, 12000, 0));
    String dome = "CTN-102";
    s.assembly(code, dome, "Sectioned dome", "ROOF", at(0, 12400, 0));
    int last = 19200;
    for (int i = 1; i <= 16; i++) {
      double f = i / 16.0;
      int diameter = (int) Math.round(19200 * StrictMath.sqrt(1 - 0.99 * f * f));
      s.part(
          dome,
          "BAND-" + i,
          course("DOME-" + i, "Dome segment " + i, "CONCRETE", last, diameter, 400, 400, 180),
          at(0, (i - 1) * 400, 0));
      last = diameter;
    }
    s.part(
        dome,
        "CROWN",
        course("CROWN", "Crown ring", "FRAME", last, last, 250, 460, 180),
        at(0, 6400, 0));
    // Curved service landings and contrasting edge rails follow the interior wall.
    for (int level = 1; level <= 2; level++) {
      String platform = "CTN-DECK-" + level;
      s.assembly(code, platform, "Inspection gallery " + level, "PLATFORM", at(0, level * 4400, 0));
      s.part(
          platform,
          "DECK",
          course("GALLERY", "Gallery deck", "FRAME", 18300, 18300, 180, 1050, 180),
          Pose.ORIGIN);
      for (int j = 0; j <= 24; j++) {
        double a = StrictMath.PI * j / 24;
        s.part(
            platform,
            "POST-" + j,
            box("GALLERY-POST", "Guard post", "GUARD", 45, 1000, 45),
            at(8140 * StrictMath.cos(a), 180, -8140 * StrictMath.sin(a)));
      }
      for (int j = 0; j < 2; j++)
        s.part(
            platform,
            "RAIL-" + j,
            course("RAIL", "Gallery guard rail", "GUARD", 16330, 16330, 55, 50, 180),
            at(0, 650 + 475 * j, 0));
    }
  }
}
