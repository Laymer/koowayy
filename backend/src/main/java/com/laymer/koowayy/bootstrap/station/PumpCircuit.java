package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static com.laymer.koowayy.bootstrap.station.Stock.generated;

import java.util.Map;

/** Secondary trains, from the bare return tee outlets to the bare supply tee inlets. */
final class PumpCircuit {
  private static final int TEE = 105;
  private static final int BEND = 150;
  private static final int RETURN_X = -1100;
  private static final int SUPPLY_Y = 2000;
  private static final int SEAL = 2;
  private static final int FLANGE = 20;
  private static final int CHECK_Y = 1100;
  private static final int CHECK_LENGTH = 320;

  private PumpCircuit() {}

  static void install(Station s) {
    for (int i = 0; i < Layout.PUMPS.size(); i++) {
      String train = Layout.tag("P", 301 + i);
      var ports =
          Equipment.pump(s, Layout.SECONDARY, train, at(Layout.PUMPS.get(i), 0, Layout.PUMP_Z));
      suction(s, train, ports.suction());
      discharge(s, train, ports.discharge());
    }
  }

  private static void suction(Station s, String train, Pose port) {
    String leg = train + "-SUCTION";
    s.assembly(train, leg, "Pump suction", "PIPE_GROUP", Pose.ORIGIN);
    Pipework.hardware(s, leg, leg + "-PORT", port, FLANGE, FLANGE);
    double y = port.y();
    double elbowX = RETURN_X + BEND;
    Pipework.run(
        s,
        leg,
        leg + "-LINK",
        "RETURN",
        at(port.x() - SEAL, y, 0),
        at(elbowX, y, 0),
        1,
        true,
        false,
        y);
    Valves.elbow(s, leg, "BEND", new Pose(elbowX, y, 0, -90, 0, 90), "RETURN");
    Valves.inline(
        s,
        leg,
        leg + "-ISOLATION",
        at(RETURN_X, y, -BEND),
        at(RETURN_X, y, Layout.SECONDARY_RETURN_Z + TEE - Layout.PUMP_Z),
        "RETURN",
        1);
    var saddle = Pipework.saddle(y);
    s.part(leg, "SUP1", saddle, new Pose(RETURN_X, 0, -650, 0, 90, 0));
    s.part(leg, "SUP2", saddle, new Pose(RETURN_X, 0, -2000, 0, 90, 0));
  }

  private static void discharge(Station s, String train, Pose port) {
    String leg = train + "-DISCHARGE";
    s.assembly(train, leg, "Pump discharge", "PIPE_GROUP", Pose.ORIGIN);
    Pipework.hardware(s, leg, leg + "-PORT", port, FLANGE, FLANGE);
    // The check valve joints supply both the valve and the adjacent pipe flanges.
    Pipework.run(
        s,
        leg,
        leg + "-LOWER",
        "SUPPLY",
        at(0, port.y() + SEAL, 0),
        at(0, CHECK_Y - SEAL - FLANGE, 0),
        1,
        true,
        false,
        0);
    checkValve(s, leg);
    // Keep feet clear of the return header, the elbow and the central valve group.
    for (int tag : new int[] {700, 1550, 3250, 3800}) {
      // Retain the published support ID while clearing the isolation valve's outlet bolts.
      int distance = tag == 3250 ? 3100 : tag;
      s.part(leg, "SUP-" + tag, Pipework.saddle(SUPPLY_Y), new Pose(0, 0, -distance, 0, 90, 0));
    }
    Pipework.run(
        s,
        leg,
        leg + "-UPPER",
        "SUPPLY",
        at(0, CHECK_Y + CHECK_LENGTH + SEAL + FLANGE, 0),
        at(0, SUPPLY_Y - BEND, 0),
        1,
        false,
        false,
        0);
    Valves.elbow(s, leg, "BEND", new Pose(0, SUPPLY_Y - BEND, 0, 0, 90, 0), "SUPPLY");
    Valves.inline(
        s,
        leg,
        leg + "-ISOLATION",
        at(0, SUPPLY_Y, -BEND),
        at(0, SUPPLY_Y, Layout.SECONDARY_SUPPLY_Z + TEE - Layout.PUMP_Z),
        "SUPPLY",
        2);
  }

  private static void checkValve(Station s, String leg) {
    String code = leg + "-CHECK";
    s.assembly(leg, code, "Vertical non-return valve", "CHECK_VALVE", at(0, CHECK_Y, 0));
    Pipework.joint(s, code, code + "-IN", at(0, -SEAL, 0));
    Pipework.joint(s, code, code + "-OUT", at(0, CHECK_LENGTH, 0));
    var neck =
        generated(
            "PM-CHECK-NECK",
            "Check valve transition",
            "IRON",
            180,
            180,
            60,
            1.7,
            "pipe-reducer",
            Map.of(
                "inletOuterDiameterMm",
                123,
                "outletOuterDiameterMm",
                180,
                "wallThicknessMm",
                8,
                "lengthMm",
                60));
    s.part(code, "INLET", neck, at(0, FLANGE, 0));
    s.part(
        code,
        "BODY",
        generated(
            "PM-CHECK-BODY",
            "DN100 non-return valve body",
            "IRON",
            180,
            180,
            160,
            5,
            "straight-pipe",
            Map.of("outerDiameterMm", 180, "wallThicknessMm", 8, "lengthMm", 160)),
        at(0, 80, 0));
    s.part(code, "OUTLET", neck, new Pose(0, CHECK_LENGTH - FLANGE, 0, 0, 0, 180));

    // Side inspection port. The neck intersects the cast shell at the saddle cut.
    Pipework.run(
        s, code, code + "-ACCESS", "IRON", at(70, 160, 0), at(170, 160, 0), 1, false, true, 0);
    Pipework.hardware(s, code, code + "-LID", new Pose(170, 160, 0, 0, 0, -90), FLANGE, FLANGE);
    s.part(
        code,
        "COVER",
        generated(
            "PM-CHECK-COVER",
            "DN100 inspection cover",
            "IRON",
            220,
            220,
            FLANGE,
            6,
            "blind-flange",
            Map.of(
                "outerDiameterMm",
                220,
                "thicknessMm",
                FLANGE,
                "boltCircleDiameterMm",
                180,
                "boltHoleCount",
                8,
                "boltHoleDiameterMm",
                18)),
        new Pose(170 + SEAL, 160, 0, 0, 0, 90));
  }
}
