package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** A fictional bank of compact reserve units for the network demonstration. */
final class ModularAnnex {
  private static final int COLUMNS = 8;
  static final int UNITS = COLUMNS * 2;
  static final int UNIT_MW = 300;
  private static final int LINE = 18000;
  private static final int EAST = 193000;
  private static final int COLLECTOR = 7000;
  private static final int REAR = -106000, FRONT = -78000, BUS = -10000;
  private static final int TERMINAL = 9000;
  private static final int PITCH = 35000;

  private ModularAnnex() {}

  /** One path for each module, in the same order as the child assemblies. */
  static List<List<List<Double>>> install(Station site) {
    var routes = new ArrayList<List<List<Double>>>();
    site.assembly("GRID", "ANNEX", "Modular generation annex", "GROUP", Pose.ORIGIN);
    for (int row = 0; row < 2; row++) {
      int z = row == 0 ? REAR : FRONT;
      int lineZ = z + COLLECTOR;
      for (int col = 0; col < COLUMNS; col++) {
        int x = (col - COLUMNS / 2) * PITCH;
        String suffix = String.format(Locale.ROOT, "%02d", row * COLUMNS + col + 1);
        String code = "SMR-" + suffix;
        site.assembly("ANNEX", code, "Modular generating unit " + suffix, "MODULE", at(x, 0, z));
        site.properties(code, Map.of("netPowerMw", UNIT_MW));
        site.part(code, "RAFT", slab(30000, 500, 19000), at(0, -500, 0));
        dome(site, code);
        machine(site, code, "TURBINE", "Turbine casing", "RETURN", -1700, 2800);
        machine(site, code, "GENERATOR", "Generator casing", "PUMP", 5500, 2400);
        site.part(
            code,
            "SHAFT",
            course("SHAFT", "Coupling sleeve", "STEEL", 640, 640, 1000, 90, 360),
            axial(4500));
        site.part(
            code,
            "GUARD",
            course("GUARD", "Coupling guard", "GUARD", 950, 950, 900, 20, 360),
            axial(4550));
        site.part(
            code,
            "TERMINAL",
            box("SMR-TERMINAL", "Generator terminal", "FRAME", 1500, 600, 1200),
            at(TERMINAL, 4200, 0));
        mast(site, code, "MAST", TERMINAL, COLLECTOR);
        site.part(code, "RISE", conductor(13200), at(TERMINAL, 4800, 0));
        site.part(code, "FEED", conductor(COLLECTOR), new Pose(TERMINAL, LINE, 0, 90, 0, 0));
        site.part(code, "SPAN", conductor(PITCH), new Pose(TERMINAL, LINE, COLLECTOR, 0, 0, -90));
        routes.add(
            List.of(
                point(x + TERMINAL, 4800, z),
                point(x + TERMINAL, LINE, z),
                point(x + TERMINAL, LINE, lineZ),
                point(EAST, LINE, lineZ),
                point(EAST, LINE, BUS),
                point(209000, LINE, BUS)));
      }
      int last = COLUMNS / 2 * PITCH + TERMINAL;
      pier(site, "TURN-" + row, last, lineZ);
      pier(site, "CORNER-" + row, EAST, lineZ);
      site.part(
          "ANNEX", "LINK-" + row, conductor(EAST - last), new Pose(last, LINE, lineZ, 0, 0, -90));
    }
    // Turn the two collectors onto a common trunk beside the existing north bus.
    pier(site, "MID", EAST, -40000);
    int z = REAR + COLLECTOR;
    for (int end : new int[] {FRONT + COLLECTOR, -40000, BUS}) {
      site.part("ANNEX", "TRUNK-" + end, conductor(end - z), new Pose(EAST, LINE, z, 90, 0, 0));
      z = end;
    }
    return List.copyOf(routes);
  }

  private static List<Double> point(int x, int y, int z) {
    return List.of(x / 1000., y / 1000., z / 1000.);
  }

  private static Stock conductor(int length) {
    return course("SMR-LINE-" + length, "Annex conductor", "BRONZE", 180, 180, length, 40, 360);
  }

  private static void pier(Station site, String tag, int x, int z) {
    site.part("ANNEX", tag + "-BASE", slab(2400, 500, 3400), at(x, -500, z));
    mast(site, "ANNEX", tag, x, z);
  }

  private static void mast(Station site, String code, String tag, int x, int z) {
    Equipment.mountingPlate(site, code, tag + "-PLATE", x, 0, z, 1000, 1000, 70, 840, 840, 300);
    site.part(
        code,
        tag + "-POST",
        box("SMR-MAST", "Collector mast", "FRAME", 490, 17130, 490),
        at(x, 70, z));
    site.part(
        code,
        tag + "-TIP",
        course("SMR-TIP", "Collector insulator", "CONCRETE", 710, 490, 800, 120, 360),
        at(x, 17200, z));
  }

  /** Five tapered rings and contrasting trim give the annex a distinct silhouette. */
  private static void dome(Station s, String code) {
    int x = -7500;
    s.part(
        code, "BASE", cover("SMR-BASE", "Containment footing", "FRAME", 12500, 500), at(x, 0, 0));
    s.part(
        code,
        "SHELL",
        course("SMR-SHELL", "Modular containment", "CONCRETE", 11600, 11600, 9000, 350, 360),
        at(x, 500, 0));
    s.part(
        code,
        "BELT",
        course("SMR-BELT", "Identification band", "GUARD", 11800, 11800, 450, 100, 360),
        at(x, 7800, 0));
    s.part(
        code,
        "RING",
        course("SMR-RING", "Dome springing ring", "FRAME", 12000, 12000, 400, 650, 360),
        at(x, 9500, 0));
    int last = 11600, y = 9900;
    for (int d : new int[] {11300, 10500, 9200, 7000, 2400}) {
      s.part(
          code,
          "DOME-" + d,
          course("SMR-DOME-" + d, "Modular dome segment", "RETURN", last, d, 1000, 220, 360),
          at(x, y, 0));
      last = d;
      y += 1000;
    }
    s.part(code, "CAP", cover("SMR-CAP", "Dome cap", "GUARD", 3200, 340), at(x, y, 0));
  }

  private static Pose axial(int x) {
    return new Pose(x, 3000, 0, 0, 0, -90);
  }

  private static void machine(
      Station s, String code, String tag, String name, String material, int start, int d) {
    s.part(
        code, tag, course("SMR-" + tag, name, material, d, d, 5960, 120, 360), axial(start + 120));
    var end = cover("SMR-END-" + d, "Machine end cover", "FRAME", d, 120);
    s.part(code, tag + "-IN", end, new Pose(start + 120, 3000, 0, 0, 0, 90));
    s.part(code, tag + "-OUT", end, axial(start + 6080));
    // Leave room between the bands for the generator terminal and both pedestals.
    for (int rib : new int[] {300, 1650, 2550, 4480, 5750})
      s.part(
          code,
          tag + "-RIB-" + rib,
          course("SMR-RIB-" + d, "Machinery stiffener", "STEEL", d + 120, d + 120, 95, 60, 360),
          axial(start + rib));
    for (int offset : new int[] {950, 5250}) {
      int x = start + offset;
      String foot = tag + "-FOOT-" + offset;
      Equipment.mountingPlate(s, code, foot, x, 0, 0, 1000, 1000, 70, 840, 840, 300);
      s.part(
          code,
          foot + "-STAND",
          box("SMR-STAND-" + d, "Machine pedestal", "FRAME", 640, 2930 - d / 2, 710),
          at(x, 70, 0));
    }
  }
}
