package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static com.laymer.koowayy.bootstrap.station.Stock.generated;

import java.util.Map;

/**
 * Pressure maintenance branch of the secondary return, with an independent instrument hierarchy.
 */
final class PressureManagement {
  private static final int X = 14000;
  private static final int AXIS = 440;
  private static final int START = Layout.SECONDARY_RETURN_Z + 105;
  private static final int FEED_Z = 8600;
  private static final String MANIFOLD = "PM-400";
  private static final Stock TEE =
      generated(
          "PM-TEE",
          "DN100 equal tee",
          "RETURN",
          162.15,
          114.3,
          210,
          3.1,
          "pipe-tee",
          Map.of(
              "mainOuterDiameterMm",
              114.3,
              "branchOuterDiameterMm",
              114.3,
              "wallThicknessMm",
              3.6,
              "lengthMm",
              210,
              "branchLengthMm",
              105));
  private static final Stock VESSEL =
      generated(
          "PM-VESSEL-900",
          "Diaphragm expansion vessel",
          "RETURN",
          900,
          900,
          2200,
          238,
          "pressure-vessel",
          Map.of("outerDiameterMm", 900, "lengthMm", 2200, "headDepthMm", 200));
  private static final Stock RELIEF =
      generated(
          "PM-PRV-100",
          "DN100 spring relief valve",
          "SUPPLY",
          290,
          220,
          520,
          32,
          "pressure-relief-valve",
          Map.of(
              "nominalDiameterMm",
              100,
              "housingDiameterMm",
              180,
              "heightMm",
              520,
              "outletHeightMm",
              160,
              "outletReachMm",
              180,
              "flangeDiameterMm",
              220,
              "flangeThicknessMm",
              20,
              "flangeBoltCircleDiameterMm",
              180,
              "flangeBoltCount",
              8,
              "flangeBoltHoleDiameterMm",
              18));
  private static final Stock GAUGE =
      generated(
          "PM-GAUGE-25",
          "Pressure gauge 25 bar",
          "SS316L",
          100,
          45,
          140,
          0.64,
          "pressure-gauge",
          Map.of(
              "dialDiameterMm",
              100,
              "depthMm",
              45,
              "rangeBar",
              25,
              "stemDiameterMm",
              15,
              "stemLengthMm",
              40));

  private PressureManagement() {}

  static void install(Station s) {
    s.assembly(Layout.PRESSURE, MANIFOLD, "Expansion manifold", "MANIFOLD", at(X, 0, START));
    // Keep relief inlets on the manifold side of every isolation valve.
    int next = 0;
    int tank = 401;
    int relief = 411;
    for (int z : new int[] {4350, 5150, 5850, 6550, 7350, 7950}) {
      int centre = z - START;
      Pipework.run(
          s,
          MANIFOLD,
          "PM-L" + z,
          "RETURN",
          at(0, AXIS, next),
          at(0, AXIS, centre - 105),
          1,
          false,
          false,
          AXIS);
      boolean safety = z == 4350 || z == 6550;
      boolean left = z == 5150 || z == 7950;
      // Local +Y along the manifold (+Z). Local +X is the branch, up or towards a vessel.
      s.part(
          MANIFOLD,
          "TEE-" + z,
          TEE,
          new Pose(0, AXIS, centre, 90, safety ? 90 : left ? 180 : 0, 0));
      if (safety) relief(s, Layout.tag("PSV", relief++), z, z == 6550);
      else vessel(s, Layout.tag("EV", tank++), z, left);
      next = centre + 105;
    }
    Pipework.run(
        s,
        MANIFOLD,
        "PM-TAIL",
        "RETURN",
        at(0, AXIS, next),
        at(0, AXIS, FEED_Z - START - 150),
        1,
        false,
        false,
        AXIS);
    makeup(s);
    instruments(s);
  }

  private static void vessel(Station s, String code, int z, boolean left) {
    // All four branches use the same local +X layout, mirrored by a half turn about Y.
    s.assembly(
        Layout.PRESSURE,
        code,
        "Thermal expansion vessel " + code,
        "EXPANSION_VESSEL",
        new Pose(X, 0, z, 0, left ? 180 : 0, 0));
    Valves.inline(s, code, code + "-ISO", at(105, AXIS, 0), at(1850, AXIS, 0), "RETURN", 1);
    s.part(code, "SADDLE-IN", Pipework.saddle(AXIS), at(450, 0, 0));
    s.part(code, "SADDLE-OUT", Pipework.saddle(AXIS), at(1500, 0, 0));
    Valves.elbow(s, code, "BEND", new Pose(1850, AXIS, 0, 180, 0, -90), "RETURN");
    Pipework.run(
        s, code, code + "-RISE", "RETURN", at(2000, 590, 0), at(2000, 848, 0), 1, false, true, 0);
    Pipework.hardware(s, code, code + "-JOINT", at(2000, 848, 0), 20, 20);
    Pipework.run(
        s, code, code + "-NECK", "STEEL", at(2000, 850, 0), at(2000, 1100, 0), 1, true, false, 0);
    s.part(code, "SHELL", VESSEL, at(2000, 1100, 0));

    var leg = section("LEG", "Vessel support leg", "BOX", 1190, 60, 60);
    int index = 0;
    for (int dx : new int[] {-260, 260}) {
      for (int dz : new int[] {-260, 260}) {
        String tag = "FOOT-" + (++index);
        Equipment.mountingPlate(s, code, tag, 2000 + dx, 0, dz, 150, 150, 16, 110, 110, 100);
        s.part(code, tag + "-LEG", leg, new Pose(2000 + dx, 16, dz, 0, 0, 90));
      }
    }
    // Gauge belongs to instrumentation even though it attaches to the vessel crown.
    gauge(s, "PI-" + code, at(X + (left ? -2000 : 2000), 3300, z));
  }

  private static void relief(Station s, String code, int z, boolean left) {
    s.assembly(
        Layout.PRESSURE,
        code,
        "Overpressure protection " + code,
        "RELIEF",
        new Pose(X, 0, z, 0, left ? 180 : 0, 0));
    Pipework.run(s, code, code + "-IN", "RETURN", at(0, 545, 0), at(0, 848, 0), 1, false, true, 0);
    Pipework.hardware(s, code, code + "-IN-J", at(0, 848, 0), 20, 20);
    s.part(code, "VALVE", RELIEF, at(0, 850, 0));
    // Side outlet +X at 160 above inlet. Terminate over an open floor drain.
    Pipework.hardware(s, code, code + "-OUT-J", new Pose(180, 1010, 0, 0, 0, -90), 20, 20);
    Pipework.run(
        s, code, code + "-OUT", "STEEL", at(182, 1010, 0), at(1150, 1010, 0), 1, true, false, 1010);
    Valves.elbow(s, code, "DRAIN-BEND", new Pose(1150, 1010, 0, 0, 0, -90), "STEEL");
    Pipework.run(
        s, code, code + "-DRAIN", "STEEL", at(1300, 860, 0), at(1300, 100, 0), 1, false, false, 0);
  }

  private static void makeup(Station s) {
    String code = "MU-420";
    s.assembly(Layout.PRESSURE, code, "Make-up water inlet", "MAKEUP", at(X, 0, FEED_Z));
    Valves.elbow(s, code, "BEND", new Pose(0, AXIS, -150, 90, 0, 0), "RETURN");
    Valves.inline(s, code, code + "-DOWNSTREAM", at(150, AXIS, 0), at(1150, AXIS, 0), "SS316L", 1);
    Valves.inline(s, code, code + "-UPSTREAM", at(1150, AXIS, 0), at(2150, AXIS, 0), "SS316L", 1);
    s.part(code, "SADDLE-IN", Pipework.saddle(AXIS), at(1950, 0, 0));
    s.part(code, "SADDLE-OUT", Pipework.saddle(AXIS), at(350, 0, 0));
    Valves.elbow(s, code, "INLET", new Pose(2150, AXIS, 0, 0, 0, -90), "SS316L");
    Pipework.run(
        s, code, code + "-FEED", "SS316L", at(2300, 290, 0), at(2300, 0, 0), 1, false, false, 0);
    gauge(s, "PI-420", at(X + 1150, AXIS + 57.15, FEED_Z));
  }

  private static void gauge(Station s, String code, Pose connection) {
    s.assembly(
        Layout.INSTRUMENTS, code, "Pressure indicator " + code, "PRESSURE_INDICATOR", connection);
    s.part(code, "DIAL", GAUGE, Pose.ORIGIN);
  }

  private static void instruments(Station s) {
    transmitter(s, "TT-601", "Temperature transmitter", 4750);
    transmitter(s, "FT-602", "Flow transmitter", 5500);
    gauge(s, "PI-603", at(X, AXIS + 57.15, 6200));

    String code = "CT-610";
    s.assembly(Layout.INSTRUMENTS, code, "Instrument cable trays", "CABLE_TRAY", at(X, 0, 4300));
    var tray = section("TRAY", "Galvanized cable trough", "U", 2100, 60, 200);
    // Rotate the U channel to run along +Z and open upwards.
    for (int i = 0; i < 2; i++) {
      s.part(code, "TRAY-" + (i + 1), tray, new Pose(420, 2400, i * 2100, -90, 0, -90));
    }
    var post = section("POST", "Instrument stand", "BOX", 2480, 80, 80);
    var bracket =
        generated(
            "PM-BRACKET",
            "Cable tray bracket",
            "ZINC",
            280,
            120,
            160,
            4.6,
            "support-bracket",
            Map.of(
                "depthMm",
                280,
                "widthMm",
                120,
                "heightMm",
                160,
                "thicknessMm",
                8,
                "holeDiameterMm",
                14));
    int n = 0;
    for (int z : new int[] {450, 1900, 2650, 3950}) {
      String tag = "STAND-" + (++n);
      Equipment.mountingPlate(s, code, tag, 600, 0, z, 180, 180, 20, 135, 135, 110);
      s.part(code, tag + "-POST", post, new Pose(600, 20, z, 0, 0, 90));
      s.part(code, tag + "-BRACKET", bracket, new Pose(560, 2370, z, 0, 180, 0));
    }
  }

  private static void transmitter(Station s, String code, String name, int z) {
    s.assembly(Layout.INSTRUMENTS, code, name, "TRANSMITTER", at(X, AXIS + 57.15, z));
    var stem =
        generated(
            "PM-PROBE",
            "Instrument process stem",
            "SS316L",
            24,
            24,
            90,
            0.15,
            "straight-pipe",
            Map.of("outerDiameterMm", 24, "wallThicknessMm", 3, "lengthMm", 90));
    var head =
        generated(
            "PM-" + code,
            name,
            "ZINC",
            110,
            90,
            85,
            0.63,
            "box-enclosure",
            Map.of("lengthMm", 110, "widthMm", 90, "heightMm", 85, "lidThicknessMm", 10));
    s.part(code, "STEM", stem, Pose.ORIGIN);
    s.part(code, "HEAD", head, at(0, 90, 0));
  }

  private static Stock section(
      String suffix, String name, String profile, int length, int width, int height) {
    int wall = profile.equals("BOX") ? 5 : 3;
    int webs = profile.equals("BOX") ? 2 : 1;
    double area = 2 * width * wall + webs * (height - 2 * wall) * wall;
    return generated(
        "PM-" + suffix,
        name,
        profile.equals("BOX") ? "FRAME" : "ZINC",
        length,
        width,
        height,
        area * length * 7.85e-6,
        "steel-beam",
        Map.of(
            "section",
            profile,
            "heightMm",
            height,
            "widthMm",
            width,
            "lengthMm",
            length,
            "webThicknessMm",
            wall,
            "flangeThicknessMm",
            wall));
  }
}
