package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static com.laymer.koowayy.bootstrap.station.Stock.generated;

import java.util.Map;

/** North utility gallery, outside the primary supply header at Z = -8500. All dimensions in mm. */
final class AccessStructures {
  private static final String RACK = "RACK-501";
  private static final String WALK = "WALK-501";
  private static final int PITCH = 2400;
  private static final int BAYS = 14;
  private static final int CAP = 4060;
  private static final int SADDLE = 140;
  private static final int RACK_Z = -9350;
  private static final int WALK_Z = -10330;
  private static final int RISE = 180;
  private static final int GOING = 250;
  private static final int STEPS = 17;
  private static final int FLOOR = (STEPS + 1) * RISE;
  private static final int LANDING = 12200;
  private static final int RAIL = 1000;

  private AccessStructures() {}

  static void install(Station s) {
    install(s, Layout.STRUCTURE);
  }

  static void install(Station s, String system) {
    // The foundation extends beyond the column grid to carry the outer anchor rows.
    s.assembly(system, "FD-501", "Hall foundation", "FOUNDATION", Pose.ORIGIN);
    s.part(
        "FD-501",
        "SLAB",
        generated(
            "ST-FOUNDATION",
            "Reinforced floor slab",
            "CONCRETE",
            36600,
            22600,
            250,
            36600.0 * 22600 * 250 * 2.4e-6,
            "concrete-slab",
            Map.of("lengthMm", 36600, "widthMm", 22600, "thicknessMm", 250)),
        at(0, -250, 0));
    StructuralBay.hall(s, system);
    int firstFrame = -BAYS * PITCH / 2;
    StructuralBay.rack(s, system, RACK, at(firstFrame, 0, RACK_Z), BAYS, PITCH, 900, CAP);
    utility(s, "UT-501", "SUPPLY", -220, 1);
    utility(s, "UT-502", "RETURN", 220, -1);
    gallery(s, system);
    stairs(s, system, "STAIR-501", -1);
    stairs(s, system, "STAIR-502", 1);
  }

  private static void utility(Station s, String code, String material, int z, int direction) {
    // Boundary sealing faces at X = ±18000. Mid-bay joints leave every support on plain pipe.
    int west = -PITCH / 2;
    int east = PITCH * BAYS + PITCH / 2;
    var start = at(west, CAP + SADDLE, z);
    var end = at(east, CAP + SADDLE, z);
    Pipework.run(
        s,
        RACK,
        code,
        material,
        direction > 0 ? start : end,
        direction > 0 ? end : start,
        BAYS + 1,
        true,
        true,
        0);
    Stock shoe = Pipework.saddle(SADDLE);
    for (int i = 0; i <= BAYS; i++) {
      s.part(RACK, code + "-SHOE-" + i, shoe, at(i * PITCH, CAP, z));
    }
  }

  private static void gallery(Station s, String system) {
    s.assembly(system, WALK, "Utility inspection platform", "PLATFORM", at(0, 0, WALK_Z));
    // Each outrigger rests on an independent outer post, then reaches the nearest rack post web.
    int underside = FLOOR - 30;
    int supportTop = underside - 2 * 160;
    var column = section("POST", supportTop - 20, 100, 100);
    var crossbar = section("OUTRIGGER", 927, 90, 160);
    for (int i = 0; i <= 10; i++) {
      int x = (i - 5) * PITCH;
      String tag = "FRAME-" + i;
      Equipment.mountingPlate(s, WALK, tag, x, 0, -350, 180, 180, 20, 140, 140, 110);
      s.part(WALK, tag + "-POST", column, new Pose(x, 20, -350, 0, 0, 90));
      s.part(WALK, tag + "-CROSS", crossbar, new Pose(x, supportTop + 80, -400, 0, -90, 0));
    }

    // Deck stringers meet above each crossbar. The two end bays overhang by 200 for the landings.
    for (int side : new int[] {-1, 1}) {
      String tag = side < 0 ? "N" : "S";
      int from = -LANDING;
      for (int bay = 1; bay <= 10; bay++) {
        int to = bay == 10 ? LANDING : (bay - 5) * PITCH;
        s.part(
            WALK,
            tag + "-BEAM-" + bay,
            section("STRINGER", to - from, 100, 160),
            at(from, underside - 80, side * 350));
        from = to;
      }
    }

    int panel = 1220;
    for (int i = 0; i < 2 * LANDING / panel; i++) {
      s.part(WALK, "PANEL-" + i, grating(panel, 41), at(-LANDING + i * panel, FLOOR, 0));
    }
    guardrails(s, WALK, -LANDING, FLOOR, 2 * LANDING, 0, 20);
  }

  private static void stairs(Station s, String system, String code, int side) {
    // Both flights ascend towards the platform. The landing provides the eighteenth rise.
    int run = STEPS * GOING;
    int climb = STEPS * RISE;
    s.assembly(
        system,
        code,
        "Utility gallery stair",
        "STAIRCASE",
        new Pose(side * (LANDING + run), 0, WALK_Z, 0, side < 0 ? 0 : 180, 0));
    var tread = grating(GOING, 9);
    for (int i = 0; i < STEPS; i++) {
      s.part(code, "TREAD-" + (i + 1), tread, at(i * GOING, (i + 1) * RISE, 0));
    }

    // Tread ends weld into the side faces of inclined box stringers. Seat the lower corners
    // on the foot plates and tie the high ends together under the landing.
    double slope = Math.atan2(climb, run);
    var stringer = section("INCLINE", Math.hypot(run, climb), 60, 200);
    for (int z : new int[] {-430, 430}) {
      String tag = z < 0 ? "LEFT" : "RIGHT";
      Equipment.mountingPlate(s, code, tag, 60, 0, z, 180, 140, 10, 130, 100, 100);
      s.part(
          code,
          tag + "-BEAM",
          stringer,
          new Pose(0, 10 + 100 * Math.cos(slope), z, 0, 0, Math.toDegrees(slope)));
    }
    s.part(
        code,
        "TIE",
        section("TIE", 800, 80, 160),
        new Pose(run - 40, FLOOR - 110, -400, 0, -90, 0));
    guardrails(s, code, 0, RISE, run, climb, STEPS);
  }

  private static void guardrails(
      Station s, String parent, int x, int y, int run, int climb, int intervals) {
    double angle = Math.toDegrees(Math.atan2(climb, run));
    for (int side : new int[] {-1, 1}) {
      int z = side * 380;
      String tag = side < 0 ? "LEFT" : "RIGHT";
      // The landing uprights are shared with the gallery. On flights, posts land on tread noses.
      int spacing = climb == 0 ? 1 : 4;
      for (int i = 0; i <= intervals; i += spacing) {
        s.part(
            parent,
            tag + "-POST-" + i,
            rail(RAIL),
            new Pose(x + run * i / intervals, y + climb * i / intervals, z, 0, 0, 90));
      }
      for (int i = 0; i < intervals; i += spacing) {
        int span = Math.min(spacing, intervals - i);
        var tube = rail(Math.hypot(run, climb) * span / intervals);
        for (int level : new int[] {RAIL / 2, RAIL}) {
          s.part(
              parent,
              tag + "-RAIL-" + level + "-" + i,
              tube,
              new Pose(x + run * i / intervals, y + climb * i / intervals + level, z, 0, 0, angle));
        }
      }
    }
  }

  private static Stock rail(double length) {
    return generated(
        "ST-RAIL-" + size(length),
        "Tubular handrail",
        "GUARD",
        length,
        42,
        42,
        length * 0.0029,
        "railing-segment",
        Map.of("lengthMm", length, "outerDiameterMm", 42));
  }

  private static Stock section(String code, double length, int width, int height) {
    double area = width * height - (width - 10) * (height - 10);
    return generated(
        "ST-" + code + "-" + size(length),
        "Gallery box section",
        "FRAME",
        length,
        width,
        height,
        area * length * 7.85e-6,
        "steel-beam",
        Map.of(
            "section",
            "BOX",
            "lengthMm",
            length,
            "heightMm",
            height,
            "widthMm",
            width,
            "webThicknessMm",
            5,
            "flangeThicknessMm",
            5));
  }

  private static long size(double length) {
    return Math.round(length * 1000);
  }

  private static Stock grating(int depth, int bars) {
    int width = 800;
    int barWidth = 5;
    int thickness = 30;
    double area = barWidth * (2 * depth + bars * (width - 2 * barWidth));
    return generated(
        "ST-GRATING-" + depth,
        "Galvanized walking grating",
        "ZINC",
        depth,
        width,
        thickness,
        area * thickness * 7.85e-6,
        "stair-tread",
        Map.of(
            "depthMm",
            depth,
            "widthMm",
            width,
            "thicknessMm",
            thickness,
            "barWidthMm",
            barWidth,
            "barCount",
            bars));
  }
}
