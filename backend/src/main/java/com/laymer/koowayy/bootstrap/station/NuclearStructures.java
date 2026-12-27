package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class NuclearStructures {
  private NuclearStructures() {}

  static void install(Station s) {
    AccessStructures.install(s, STRUCTURE);
    for (int z : new int[] {-220, 220}) {
      String tag = z < 0 ? "RED" : "TEAL";
      for (int side : new int[] {-1, 1}) {
        String terminal = "MN-END-" + tag + "-" + side;
        s.assembly(
            "RACK-501",
            terminal,
            "Gallery termination",
            "TERMINAL",
            new Pose(16800 + side * 18000, 4200, z, 0, 0, -90 * side));
        HeatTransfer.blind(s, terminal, Pose.ORIGIN);
      }
    }
    // Place the external pump house on a separate foundation in the yard.
    s.part(STRUCTURE, "YARD", slab(28500, 300, 7000), at(-8000, -300, -15700));
  }
}
