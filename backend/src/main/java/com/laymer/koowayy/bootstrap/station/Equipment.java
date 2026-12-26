package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static com.laymer.koowayy.bootstrap.station.Stock.generated;
import static java.util.Map.entry;

import java.util.Map;
import java.util.UUID;

/** Equipment templates in millimetres. The pump drive runs along +X. */
final class Equipment {
  private Equipment() {}

  private static final int PLINTH = 160;
  private static final int RAIL = 56;
  private static final int DECK = PLINTH + RAIL + 24;
  private static final int AXIS = 200;
  private static final int MOTOR_AXIS = 140;
  private static final int SUCTION = 140;
  private static final int DISCHARGE = 480;

  /** Sealing face poses relative to the train. Local +Y is the outward normal. */
  record Ports(Pose suction, Pose discharge) {}

  /** Place at floor level under the casing. Both integral DN100 flanges are 20 mm thick. */
  static Ports pump(Station s, String parent, String code, Pose pose) {
    s.assembly(parent, code, "Circulation pump train", "PUMP_TRAIN", pose);
    base(s, code);
    String pump = code + "-PUMP";
    s.assembly(code, pump, "Centrifugal pump", "PUMP", at(0, DECK, 0));
    casing(s, pump);
    String motor = code + "-MOTOR";
    s.assembly(code, motor, "Electric drive", "MOTOR", at(250, DECK, 0));
    motor(s, motor);
    String guard = code + "-GUARD";
    s.assembly(code, guard, "Coupling protection", "GUARD", at(0, DECK, 0));
    guard(s, guard);
    return new Ports(new Pose(-SUCTION, DECK + AXIS, 0, 0, 0, 90), at(0, DECK + DISCHARGE, 0));
  }

  static Stock impeller() {
    return Stock.model(
        "EQ-IMPELLER-200",
        "Closed impeller 200 mm",
        "BRONZE",
        200,
        200,
        42,
        3.4,
        UUID.fromString("fc40d91c-9c31-45c5-9296-c134ab94b903"));
  }

  private static void base(Station s, String code) {
    var foundation = code + "-FOUNDATION";
    s.assembly(code, foundation, "Concrete foundation", "FOUNDATION", Pose.ORIGIN);
    s.part(
        foundation,
        "PLINTH",
        generated(
            "EQ-PLINTH",
            "Pump plinth",
            "CONCRETE",
            1020,
            500,
            PLINTH,
            196,
            "concrete-slab",
            Map.of("lengthMm", 1020, "widthMm", 500, "thicknessMm", PLINTH)),
        at(295, 0, 0));

    var frame = code + "-FRAME";
    s.assembly(code, frame, "Base frame", "FRAME", at(0, PLINTH, 0));
    var runner = boxSection("RUNNER", "Longitudinal rail", "FRAME", 940, 60, RAIL);
    s.part(frame, "LEFT", runner, at(-175, RAIL / 2, -125));
    s.part(frame, "RIGHT", runner, at(-175, RAIL / 2, 125));
    var cross = boxSection("CROSS", "Cross member", "FRAME", 190, 60, RAIL);
    s.part(frame, "FRONT", cross, new Pose(0, RAIL / 2, 95, 0, 90, 0));
    s.part(frame, "REAR", cross, new Pose(450, RAIL / 2, 95, 0, 90, 0));
    // The foundation bolts pass outside the runners and embed 97 mm into the plinth.
    mountingPlate(s, frame, "DECK", 295, RAIL, 0, 940, 420, 24, 880, 360, 180);
  }

  private static void casing(Station s, String code) {
    var pump =
        generated(
            "EQ-CASING-100",
            "Centrifugal pump casing DN100",
            "PUMP",
            250,
            300,
            430,
            47,
            "pump-casing",
            Map.ofEntries(
                entry("casingDiameterMm", 300),
                entry("casingWidthMm", 150),
                entry("axisHeightMm", AXIS),
                entry("suctionBoreDiameterMm", 107),
                entry("suctionReachMm", SUCTION),
                entry("suctionFlangeDiameterMm", 220),
                entry("suctionBoltCircleDiameterMm", 180),
                entry("suctionBoltHoleCount", 8),
                entry("suctionBoltHoleDiameterMm", 18),
                entry("dischargeBoreDiameterMm", 107),
                entry("dischargeHeightMm", DISCHARGE),
                entry("dischargeFlangeDiameterMm", 220),
                entry("dischargeBoltCircleDiameterMm", 180),
                entry("dischargeBoltHoleCount", 8),
                entry("dischargeBoltHoleDiameterMm", 18),
                entry("flangeThicknessMm", 20)));
    s.part(code, "CASING", pump, Pose.ORIGIN);
    // The hub underside faces the drive. The eye faces the suction port.
    s.part(code, "IMPELLER", impeller(), new Pose(12, AXIS, 0, 0, 0, 90));
    s.part(
        code,
        "SADDLE",
        generated(
            "EQ-SADDLE",
            "Casing saddle",
            "FRAME",
            70,
            300,
            125,
            4,
            "pipe-support",
            Map.of(
                "pipeDiameterMm",
                300,
                "axisHeightMm",
                AXIS,
                "lengthMm",
                70,
                "widthMm",
                300,
                "plateThicknessMm",
                9)),
        Pose.ORIGIN);
    var footScrew = screw(12, 30, 1.75);
    int number = 0;
    for (int x : new int[] {-20, 20}) {
      for (int z : new int[] {-115, 115}) {
        s.part(code, "FOOT-" + (++number), footScrew, at(x, 9, z));
      }
    }
    s.part(code, "SHAFT", tube("SHAFT", "Pump shaft", "SS316L", 38, 6, 158), alongDrive(12));
    s.part(code, "BEARING", tube("BEARING", "Bearing housing", "IRON", 84, 38, 40), alongDrive(75));
    s.part(
        code,
        "COUPLING",
        tube("COUPLING", "Shaft coupling", "STEEL", 74, 38, 100),
        alongDrive(120));
    var casingScrew = screw(8, 24, 1.25);
    for (int i = 0; i < 6; i++) {
      double angle = i * Math.PI / 3;
      s.part(
          code,
          "SCREW-" + (i + 1),
          casingScrew,
          new Pose(75, AXIS + 51 * StrictMath.cos(angle), 51 * StrictMath.sin(angle), 0, 0, -90));
    }
  }

  private static Pose alongDrive(int x) {
    return new Pose(x, AXIS, 0, 0, 0, -90);
  }

  private static void motor(Station s, String code) {
    int rise = AXIS - MOTOR_AXIS;
    mountingPlate(s, code, "RISER", 200, 0, 0, 310, 340, rise, 260, 290, 80);
    s.part(
        code,
        "BODY",
        generated(
            "EQ-DRIVE-260",
            "Finned electric motor",
            "RETURN",
            480,
            280,
            270,
            72,
            "electric-motor",
            Map.of(
                "frameDiameterMm",
                260,
                "lengthMm",
                400,
                "finCount",
                36,
                "finHeightMm",
                18,
                "shaftDiameterMm",
                38,
                "shaftLengthMm",
                80,
                "axisHeightMm",
                MOTOR_AXIS,
                "footLengthMm",
                200,
                "footWidthMm",
                280,
                "footThicknessMm",
                15)),
        at(0, rise, 0));
    s.part(
        code,
        "TERMINAL",
        generated(
            "EQ-TERMINAL",
            "Motor terminal box",
            "RETURN",
            160,
            120,
            90,
            1.3,
            "box-enclosure",
            Map.of("lengthMm", 160, "widthMm", 120, "heightMm", 90, "lidThicknessMm", 12)),
        at(205, AXIS + 112, 0));
    s.part(
        code,
        "FAN",
        generated(
            "EQ-FAN",
            "Cooling fan hood",
            "FRAME",
            260,
            260,
            90,
            1.6,
            "round-cover",
            Map.of("outerDiameterMm", 260, "depthMm", 90, "wallThicknessMm", 3)),
        alongDrive(374));
    var capScrew = screw(16, 60, 2);
    int number = 0;
    for (int x : new int[] {120, 280}) {
      for (int z : new int[] {-120, 120}) {
        s.part(code, "FOOT-" + (++number), capScrew, at(x, rise + 15, z));
      }
    }
  }

  private static void guard(Station s, String code) {
    s.part(
        code, "SLEEVE", tube("GUARD", "Coupling guard", "GUARD", 126, 118, 124), alongDrive(116));
    var post = boxSection("POST", "Guard support", "GUARD", 139, 22, 22);
    s.part(code, "FRONT", post, new Pose(136, 0, 0, 0, 0, 90));
    s.part(code, "REAR", post, new Pose(220, 0, 0, 0, 0, 90));
  }

  private static Stock boxSection(
      String key, String name, String material, int length, int width, int height) {
    int wall = 3;
    double area = width * height - (width - 2 * wall) * (height - 2 * wall);
    return generated(
        "EQ-" + key,
        name,
        material,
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
            "widthMm",
            width,
            "heightMm",
            height,
            "webThicknessMm",
            wall,
            "flangeThicknessMm",
            wall));
  }

  private static Stock tube(
      String key, String name, String material, int diameter, int bore, int length) {
    double mass = Math.PI / 4 * (diameter * diameter - bore * bore) * length * 7.85e-6;
    return generated(
        "EQ-" + key,
        name,
        material,
        diameter,
        diameter,
        length,
        mass,
        "straight-pipe",
        Map.of(
            "outerDiameterMm",
            diameter,
            "wallThicknessMm",
            (diameter - bore) / 2,
            "lengthMm",
            length));
  }

  private static Stock screw(int diameter, int length, double pitch) {
    int head = diameter * 3 / 2;
    double mass = Math.PI / 4 * (diameter * diameter * length + head * head * diameter) * 7.85e-6;
    return generated(
        "EQ-SOCKET-M" + diameter + "-" + length,
        "Socket screw M" + diameter + " × " + length,
        "ZINC",
        head,
        head,
        length + diameter,
        mass,
        "socket-screw",
        Map.of(
            "threadDiameterMm",
            diameter,
            "lengthMm",
            length,
            "threadLengthMm",
            Math.min(length, 44),
            "pitchMm",
            pitch,
            "headDiameterMm",
            head,
            "headHeightMm",
            diameter,
            "socketAcrossFlatsMm",
            diameter - 2,
            "socketDepthMm",
            diameter / 2));
  }

  /** Drilled plate and four M16 anchors. Coordinates locate the centre of its underside. */
  static void mountingPlate(
      Station s,
      String assembly,
      String suffix,
      int x,
      int y,
      int z,
      int length,
      int width,
      int thickness,
      int pitchX,
      int pitchZ,
      int boltLength) {
    if (thickness <= 0
        || pitchX <= 30
        || pitchZ <= 30
        || length - pitchX < 30
        || width - pitchZ < 30
        || boltLength <= thickness + 3) {
      throw new IllegalArgumentException("Invalid M16 mounting pattern");
    }
    String key = "EQ-PLATE-" + length + "X" + width + "X" + thickness + "-" + pitchX + "X" + pitchZ;
    double mass = ((double) length * width - 4 * Math.PI * 9 * 9) * thickness * 7.85e-6;
    var plate =
        generated(
            key,
            "Equipment mounting plate",
            "FRAME",
            length,
            width,
            thickness,
            mass,
            "baseplate",
            Map.of(
                "lengthMm",
                length,
                "widthMm",
                width,
                "thicknessMm",
                thickness,
                "holeSpacingXMm",
                pitchX,
                "holeSpacingZMm",
                pitchZ,
                "holeDiameterMm",
                18));
    var washer =
        generated(
            "EQ-WASHER-17",
            "Anchor washer 17 mm",
            "ZINC",
            30,
            30,
            3,
            0.0113,
            "washer",
            Map.of("outerDiameterMm", 30, "innerDiameterMm", 17, "thicknessMm", 3));
    double corners = 48 / Math.sqrt(3);
    var anchor =
        generated(
            "EQ-ANCHOR-M16-" + boltLength,
            "Anchor bolt M16 × " + boltLength,
            "ZINC",
            corners,
            24,
            boltLength + 10,
            0.035 + boltLength * 0.00158,
            "hex-bolt",
            Map.of(
                "threadDiameterMm",
                16,
                "lengthMm",
                boltLength,
                "threadLengthMm",
                Math.min(44, boltLength),
                "pitchMm",
                2,
                "headAcrossFlatsMm",
                24,
                "headHeightMm",
                10));
    s.part(assembly, suffix, plate, at(x, y, z));
    int number = 0;
    for (int dx : new int[] {-1, 1}) {
      for (int dz : new int[] {-1, 1}) {
        String corner = suffix + "-" + (++number);
        double px = x + dx * pitchX / 2.0;
        double pz = z + dz * pitchZ / 2.0;
        s.part(assembly, corner + "-WASHER", washer, at(px, y + thickness, pz));
        s.part(assembly, corner + "-BOLT", anchor, at(px, y + thickness + 3, pz));
      }
    }
  }
}
