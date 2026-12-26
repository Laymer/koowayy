package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static com.laymer.koowayy.bootstrap.station.Stock.generated;

import java.util.Map;
import java.util.TreeMap;

/** Four DN100 headers and three parallel counterflow plate packs. All coordinates in mm. */
final class HeatTransfer {
  private HeatTransfer() {}

  private static final int PORT = 350;
  private static final int PLATES = 150;
  private static final int PITCH = 4;
  private static final int FRAME = 50;
  private static final int FACE = PLATES * PITCH / 2 + FRAME;
  private static final int NOZZLE = FACE + 200;
  private static final int TEE = 105;
  private static final Stock FITTING =
      generated(
          "HX-TEE-100",
          "Equal tee DN100",
          "STEEL",
          162.15,
          114.3,
          210,
          2.7,
          "pipe-tee",
          Map.of(
              "mainOuterDiameterMm",
              114.3,
              "branchOuterDiameterMm",
              114.3,
              "wallThicknessMm",
              3.6,
              "lengthMm",
              2 * TEE,
              "branchLengthMm",
              TEE));
  private static final Stock BLIND =
      generated(
          "HX-BLIND-100",
          "Blind flange DN100",
          "STEEL",
          220,
          220,
          20,
          5.65,
          "blind-flange",
          Map.of(
              "outerDiameterMm",
              220,
              "thicknessMm",
              20,
              "boltCircleDiameterMm",
              180,
              "boltHoleCount",
              8,
              "boltHoleDiameterMm",
              18));

  static void install(Station s) {
    for (int i = 0; i < Layout.EXCHANGERS.size(); i++) {
      exchanger(s, Layout.tag("HX", 201 + i), Layout.EXCHANGERS.get(i));
    }
    header(s, "HDR-101", Layout.PRIMARY_SUPPLY_Z, true, true);
    header(s, "HDR-102", Layout.PRIMARY_RETURN_Z, true, false);
    header(s, "HDR-301", Layout.SECONDARY_SUPPLY_Z, false, true);
    header(s, "HDR-302", Layout.SECONDARY_RETURN_Z, false, false);
  }

  /** X = −16000 is the district network boundary. Blind the opposite end for servicing. */
  private static void header(Station s, String code, int z, boolean primary, boolean supply) {
    String system = primary ? Layout.PRIMARY : Layout.SECONDARY;
    String material = supply ? "SUPPLY" : "RETURN";
    int y = supply ? 2000 : 440;
    s.assembly(system, code, supply ? "Supply header" : "Return header", "HEADER", at(0, y, z));
    var takeoffs = new TreeMap<Integer, Integer>();
    int direction = primary ? 1 : -1;
    int index = 0;
    for (int centre : Layout.EXCHANGERS) {
      int x = centre - direction * PORT;
      takeoffs.put(x, direction);
      branch(s, system, code + "-B" + (++index), material, x, y, z, direction, primary && supply);
    }
    if (!primary) {
      for (int pump : Layout.PUMPS) takeoffs.put(supply ? pump : pump - 1100, 1);
      if (!supply) takeoffs.put(14000, 1); // Pressure management connection.
    }
    int start = -16000;
    index = 0;
    for (var entry : takeoffs.entrySet()) {
      int x = entry.getKey();
      span(s, code, ++index, material, start, x - TEE, y, false);
      // Local +Y along X, with local +X turned towards the equipment.
      s.part(code, "TEE-" + index, FITTING, new Pose(x, 0, 0, -90 * entry.getValue(), 0, -90));
      start = x + TEE;
    }
    span(s, code, index + 1, material, start, 16000, y, true);
    blind(s, code, new Pose(16000, 0, 0, 0, 0, -90));
  }

  private static void span(
      Station s, String code, int index, String material, int start, int end, int y, boolean last) {
    int length = end - start;
    int spools = Math.max(1, Math.round(length / 1500f));
    Pipework.run(
        s,
        code,
        code + "-R" + index,
        material,
        at(start, 0, 0),
        at(end, 0, 0),
        spools,
        false,
        last,
        length < 300 ? 0 : y);
  }

  private static void blind(Station s, String parent, Pose face) {
    String code = parent + "-CAP";
    Pipework.hardware(s, parent, code, face, 20, 20);
    s.part(code, "BLIND", BLIND, new Pose(0, 2, 0, 180, 0, 0));
  }

  /** Branches start at the tee outlet. Only the lower runs get floor saddles. */
  private static void branch(
      Station s,
      String system,
      String code,
      String material,
      int x,
      int y,
      int z,
      int direction,
      boolean filter) {
    s.assembly(system, code, "Exchanger branch", "BRANCH", at(x, y, z + direction * TEE));
    int end = Layout.EXCHANGER_Z - z - direction * (TEE + NOZZLE + 2);
    int valveEnd = end - direction * 900;
    Valves.inline(
        s,
        code,
        code + "-V",
        Pose.ORIGIN,
        at(0, 0, valveEnd),
        material,
        Math.abs(valveEnd) > 3000 ? 2 : 1);
    // Place floor saddles on either side of the valve, away from the interspool joints.
    if (Math.abs(valveEnd) > 2500) {
      for (int fraction : new int[] {15, 35, 65, 85}) {
        s.part(
            code,
            "SUP-" + fraction,
            Pipework.saddle(y),
            new Pose(0, -y, valveEnd * fraction / 100.0, 0, 90, 0));
      }
    }
    int tail = valveEnd;
    if (filter) {
      strainer(s, code, code + "-STR", valveEnd + TEE);
      tail += 2 * TEE;
    }
    Pipework.run(
        s,
        code,
        code + "-TAIL",
        material,
        at(0, 0, tail),
        at(0, 0, end),
        1,
        false,
        true,
        y == 440 ? y : 0);
    Pipework.hardware(s, code, code + "-J", new Pose(0, 0, end, direction * 90, 0, 0), 20, 20);
  }

  /** T-strainer with a removable basket and a pressure tapping above the main bore. */
  private static void strainer(Station s, String parent, String code, int z) {
    s.assembly(parent, code, "Primary strainer", "STRAINER", at(0, 0, z));
    s.part(code, "BODY", FITTING, new Pose(0, 0, 0, 0, -90, -90));
    Pipework.run(
        s, code, code + "-LEG", "SUPPLY", at(0, -TEE, 0), at(0, -300, 0), 1, false, true, 0);
    blind(s, code, new Pose(0, -300, 0, 180, 0, 0));
    s.part(
        code,
        "BASKET",
        generated(
            "HX-BASKET",
            "Strainer basket",
            "SS316L",
            103,
            103,
            300,
            0.8,
            "round-cover",
            Map.of("outerDiameterMm", 103, "depthMm", 300, "wallThicknessMm", 1)),
        new Pose(0, 0, 0, 180, 0, 0));
    s.part(
        code,
        "GAUGE",
        generated(
            "HX-GAUGE",
            "Primary pressure gauge",
            "STEEL",
            100,
            45,
            140,
            0.45,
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
                40)),
        at(0, 57.15, 0));
  }

  private static void exchanger(Station s, String code, int x) {
    s.assembly(
        Layout.TRANSFER,
        code,
        "Plate heat exchanger " + code,
        "HEAT_EXCHANGER",
        at(x, 0, Layout.EXCHANGER_Z));
    Stock frame =
        generated(
            "HX-FRAME",
            "Exchanger pressure frame",
            "FRAME",
            FRAME,
            1200,
            2000,
            924,
            "exchanger-frame",
            Map.of(
                "widthMm",
                1200,
                "heightMm",
                2000,
                "thicknessMm",
                FRAME,
                "portDiameterMm",
                107.1,
                "portSpacingYMm",
                1560,
                "portSpacingZMm",
                2 * PORT,
                "rodHoleDiameterMm",
                28,
                "rodHoleCount",
                6));
    Stock plate =
        generated(
            "HX-PLATE",
            "Chevron heat transfer plate",
            "SS316L",
            PITCH,
            1040,
            2000,
            13.2,
            "exchanger-plate",
            Map.of(
                "widthMm",
                1040,
                "heightMm",
                2000,
                "thicknessMm",
                PITCH,
                "portDiameterMm",
                107.1,
                "portSpacingYMm",
                1560,
                "portSpacingZMm",
                2 * PORT));
    String pack = code + "-PACK";
    s.assembly(code, pack, "Plate pack", "PLATE_PACK", new Pose(0, 220, -FACE, 0, -90, 0));
    s.part(pack, "FIXED", frame, Pose.ORIGIN);
    for (int i = 0; i < PLATES; i++)
      s.part(pack, "PLATE-" + (i + 1), plate, at(FRAME + i * PITCH, 0, 0));
    s.part(pack, "MOVING", frame, at(2 * FACE - FRAME, 0, 0));
    ties(s, pack);
    for (int side : new int[] {-1, 1}) {
      String end = code + (side < 0 ? "-PRI" : "-SEC");
      s.assembly(code, end, "Exchanger end connections", "CONNECTIONS", at(0, 0, side * FACE));
      s.part(
          end,
          "FOOT",
          generated(
              "HX-FOOT",
              "Exchanger footing",
              "CONCRETE",
              1400,
              320,
              200,
              215,
              "concrete-slab",
              Map.of("lengthMm", 1400, "widthMm", 320, "thicknessMm", 200)),
          at(0, 0, -side * FRAME / 2));
      Equipment.mountingPlate(
          s, end, "BASE", 0, 200, -side * FRAME / 2, 1300, 240, 20, 1200, 160, 160);
      for (int y : new int[] {440, 2000}) {
        for (int bank : new int[] {-1, 1}) {
          int offset = bank * PORT;
          String stub = end + "-" + y + (bank == side ? "-LIVE" : "-DEAD");
          int depth = side * (NOZZLE - FACE);
          Pipework.run(
              s,
              end,
              stub,
              y == 440 ? "RETURN" : "SUPPLY",
              at(offset, y, 0),
              at(offset, y, depth),
              1,
              false,
              true,
              0);
          if (bank != side) blind(s, stub, new Pose(0, 0, depth, side * 90, 0, 0));
        }
      }
    }
  }

  private static void ties(Station s, String pack) {
    int length = 2 * FACE + 80;
    Stock rod =
        generated(
            "HX-TIE",
            "M24 compression rod",
            "STEEL",
            24,
            24,
            length,
            2.77,
            "threaded-rod",
            Map.of("threadDiameterMm", 24, "lengthMm", length, "pitchMm", 3));
    Stock washer =
        generated(
            "HX-WASHER",
            "Compression washer",
            "ZINC",
            48,
            48,
            4,
            0.04,
            "washer",
            Map.of("outerDiameterMm", 48, "innerDiameterMm", 26, "thicknessMm", 4));
    Stock nut =
        generated(
            "HX-NUT",
            "M24 compression nut",
            "ZINC",
            72 / Math.sqrt(3),
            36,
            19,
            0.105,
            "hex-nut",
            Map.of("threadDiameterMm", 24, "heightMm", 19, "acrossFlatsMm", 36, "pitchMm", 3));
    int index = 0;
    for (int z : new int[] {-572, 572}) {
      for (int row = 0; row < 6; row++) {
        String tag = "TIE-" + (++index);
        double y = (row + 0.5) * 2000 / 6;
        s.part(pack, tag, rod, new Pose(-40, y, z, 0, 0, -90));
        for (int side : new int[] {-1, 1}) {
          int face = side < 0 ? 0 : 2 * FACE;
          String end = tag + (side < 0 ? "-F" : "-B");
          s.part(pack, end + "-W", washer, new Pose(face, y, z, 0, 0, -90 * side));
          s.part(pack, end + "-N", nut, new Pose(face + side * 4, y, z, 0, 0, -90 * side));
        }
      }
    }
  }
}
