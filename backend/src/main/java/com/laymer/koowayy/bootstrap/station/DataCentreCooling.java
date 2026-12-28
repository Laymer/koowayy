package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.DataCentreHall.*;
import static com.laymer.koowayy.bootstrap.station.DataCentreParts.*;
import static com.laymer.koowayy.bootstrap.station.DataCentrePipes.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

/**
 * An independent chilled water circuit on each side of the hall. Pumps lift the warm water from the
 * air handlers to the coolers on the roof, from where it returns cold.
 */
final class DataCentreCooling {
  private static final int COOLERS = AISLES + 1;

  /** Distances from the centre line of the hall, and heights above ground. */
  private static final int HANDLER_X = 11700, COLD_X = 13100, WARM_X = 13700;

  private static final int HEADER_Y = 4600, CROSSING_Y = 5200, COIL_Y = 2000, TAKEOFF_Z = 800;

  private static final int ROOF_X = 12025, ROOF_COLD_X = 11425, ROOF_WARM_X = 12625;
  private static final int ROOF_HEADER_Y = 9500, ROOF_COIL_Y = 10400, ROOF_TAKEOFF_Z = 700;

  /** Front ends of the headers, and the corners in the pump bay. */
  private static final int END = 25000, WARM_END = -8000, PUMP_Z = -10000, COLD_END = -12500;

  private static final int PUMP_AXIS = BASE + 440, PUMP_OUTLET = BASE + 720, SUCTION = 140, SEAL = 2;

  private static final Point UP = point(0, 1, 0), FRONTWARDS = point(0, 0, 1);

  private DataCentreCooling() {}

  static void install(Station s, String hall) {
    for (int side : new int[] {-1, 1}) {
      String compass = side < 0 ? "West" : "East", suffix = side < 0 ? "-W" : "-E";
      String gallery = hall + "-GALLERY" + suffix, roof = hall + "-ROOF" + suffix;
      s.assembly(hall, gallery, compass + " cooling gallery", "GALLERY", Pose.ORIGIN);
      for (int i = 1; i <= AISLES; i++) handler(s, gallery, gallery + "-AHU-" + i, side, i);
      headers(s, gallery, side);
      s.assembly(hall, roof, compass + " roof coolers", "ROOF", Pose.ORIGIN);
      for (int i = 1; i <= COOLERS; i++) cooler(s, roof, roof + "-C" + i, side, i);
      roofHeaders(s, roof, side);
      railings(s, roof, side);
      pump(s, hall, hall + "-PUMP" + suffix, side);
    }
  }

  private static void handler(Station s, String gallery, String code, int side, int number) {
    int z = aisleCentre(number);
    s.assembly(
        gallery,
        code,
        "Air handling unit " + number,
        "AIR_HANDLER",
        new Pose(side * HANDLER_X, BASE, z, 0, side > 0 ? 0 : 180, 0));
    for (int x : new int[] {-850, 850})
      s.part(
          code,
          x < 0 ? "SKID-FRONT" : "SKID-REAR",
          beam(DETAIL + "SKID", "Base rail", "FRAME", "I", 5000, 120, 160, 9),
          new Pose(x, 80, -2500, 0, -90, 0));
    s.part(
        code,
        "CASING",
        cabinet(SITE + "AIR-HANDLER", "Air handler casing", PANEL, 2300, 3300, 5000),
        at(0, 160, 0));
    s.part(
        code,
        "FAN-WALL",
        sheet(HALL + "FAN-WALL", "Fan wall plate", "RETURN", 16, 3000, 4700),
        at(-1148, 310, 0));
    var cowl = pipe(HALL + "COWL", "Fan cowl", PANEL, 1300, 15, 200);
    int number2 = 0;
    for (int y : new int[] {1060, 2510})
      for (int offset : new int[] {-1560, 0, 1560}) {
        String tag = "FAN-" + ++number2;
        s.part(code, tag + "-COWL", cowl, new Pose(-1150, y, offset, 0, 0, 90));
        fan(s, code, tag, "Air handler fan", 1240, 7, new Pose(-1175, y, offset, 0, 0, 90));
      }
    for (int offset : new int[] {-1200, 1200})
      s.part(
          code,
          offset < 0 ? "INTAKE-1" : "INTAKE-2",
          grille(DETAIL + "INTAKE", "Air intake louvre", "FRAME", 2700, 2300, 40, 26, 30),
          new Pose(1190, 3160, offset, 0, 0, -90));
    s.part(
        code,
        "CONTROLS",
        cabinet(DETAIL + "CONTROLS", "Air handler controls", "FRAME", 600, 900, 240),
        at(-400, 1000, 2620));
    coil(s, gallery, code + "-COIL", side, z);
  }

  /** Rotor and motor. The local axis points in the direction of the air. */
  private static void fan(
      Station s, String code, String tag, String name, int diameter, int blades, Pose pose) {
    int height = 150, shift = height;
    s.part(code, tag + "-ROTOR", DataCentreParts.fan(name + " rotor", "PUMP", diameter, height, blades), pose);
    boolean upward = pose.rz() == 0;
    s.part(
        code,
        tag + "-MOTOR",
        cover(DETAIL + "FAN-MOTOR", "Fan motor", "FRAME", 280, 90),
        new Pose(
            pose.x() - (upward ? 0 : shift),
            pose.y() + (upward ? shift : 0),
            pose.z(),
            pose.rx(),
            pose.ry(),
            pose.rz()));
  }

  /** Cold water passes an isolation valve, warms up in the coil and leaves above the headers. */
  private static void coil(Station s, String gallery, String code, int side, int z) {
    s.assembly(gallery, code, "Coil connections", "PIPE_GROUP", Pose.ORIGIN);
    double x = side * HANDLER_X, bend = BRANCH.bend();
    int in = z - TAKEOFF_Z, out = z + TAKEOFF_Z;
    var valveEnd = point(x + side * bend, HEADER_Y, in);
    Valves.inline(
        s,
        code,
        code + "-VALVE",
        at(side * (COLD_X - OUTLET), HEADER_Y, in),
        valveEnd.pose(),
        COLD,
        1);
    route(
        s,
        code,
        "INLET",
        BRANCH,
        COLD,
        valveEnd,
        point(x, HEADER_Y, in),
        point(x, COIL_Y, in),
        point(x, COIL_Y, z));
    var rise = point(x, CROSSING_Y - bend, out);
    route(
        s, code, "OUTLET", BRANCH, WARM, point(x, COIL_Y, z), point(x, COIL_Y, out), rise);
    var corner = point(side * WARM_X, CROSSING_Y, out);
    var from = elbow(s, code, "OUTLET-TURN", BRANCH, WARM, point(x, CROSSING_Y, out), UP, corner);
    var to = corner.plus(point(side, 0, 0), -bend);
    Pipework.run(s, code, code + "-CROSSING", WARM, from.pose(), to.pose(), 2, false, false, 0);
    route(s, code, "OUTLET-DROP", BRANCH, WARM, to, corner, point(side * WARM_X, HEADER_Y + OUTLET, out));
  }

  private static void headers(Station s, String gallery, int side) {
    String code = gallery + "-HEADERS";
    s.assembly(gallery, code, "Chilled water headers", "HEADER", Pose.ORIGIN);
    double bend = MAIN.bend();
    var coldStart = point(side * COLD_X, HEADER_Y, COLD_END + bend);
    var warmStart = point(side * WARM_X, HEADER_Y, END);
    var cold = new double[AISLES];
    var warm = new double[AISLES];
    for (int i = 0; i < AISLES; i++) {
      cold[i] = aisleCentre(AISLES - i) - TAKEOFF_Z - coldStart.z();
      warm[i] = END - aisleCentre(i + 1) - TAKEOFF_Z;
    }
    var coldEnd = point(side * COLD_X, HEADER_Y, END);
    header(s, code, "COLD", COLD, coldStart, coldEnd, point(-side, 0, 0), cold);
    cap(s, code, "COLD-CAP", COLD, coldEnd, FRONTWARDS);
    header(
        s, code, "WARM", WARM, warmStart, point(side * WARM_X, HEADER_Y, WARM_END + bend), UP, warm);
    cap(s, code, "WARM-CAP", WARM, warmStart, FRONTWARDS);
    var bracket =
        Stock.generated(
            DETAIL + "BRACKET",
            "Header bracket",
            "FRAME",
            1250,
            240,
            500,
            62,
            "support-bracket",
            Map.of(
                "depthMm", 1250, "widthMm", 240, "heightMm", 500, "thicknessMm", 12, "holeDiameterMm",
                18));
    for (int i = 1; i <= AISLES; i++) {
      int z = FRONT - i * BAY, shelf = HEADER_Y - 400;
      s.part(
          code,
          "BRACKET-" + i,
          bracket,
          new Pose(side * (OUTER_COLUMN - 150), shelf, z, 0, side > 0 ? 180 : 0, 0));
      s.part(code, "SADDLE-" + i + "-COLD", saddle(400), new Pose(side * COLD_X, shelf, z, 0, 90, 0));
      s.part(code, "SADDLE-" + i + "-WARM", saddle(400), new Pose(side * WARM_X, shelf, z, 0, 90, 0));
    }
  }

  private static int coolerCentre(int number) {
    return FRONT - BAY / 2 - (number - 1) * BAY;
  }

  private static void cooler(Station s, String roof, String code, int side, int number) {
    int z = coolerCentre(number);
    s.assembly(roof, code, "Roof cooler " + number, "COOLER", at(side * ROOF_X, ROOF, z));
    var leg = tube(DETAIL + "COOLER-LEG", "Cooler leg", "FRAME", 120, 700);
    int index = 0;
    for (int x : new int[] {-1700, 1700})
      for (int offset : new int[] {-2600, 0, 2600})
        s.part(code, "LEG-" + ++index, leg, new Pose(x, 0, offset, 0, 0, 90));
    s.part(
        code,
        "CASING",
        cabinet(SITE + "ROOF-COOLER", "Roof cooler casing", "RETURN", 3900, 1500, 5900),
        at(0, 700, 0));
    s.part(
        code,
        "DECK",
        sheet(HALL + "FAN-DECK", "Fan deck", DARK, 3640, 12, 5640),
        at(0, 2200, 0));
    for (int face : new int[] {-1, 1})
      s.part(
          code,
          face < 0 ? "COIL-W" : "COIL-E",
          grille(DETAIL + "COIL", "Cooler coil", "ZINC", 1200, 5600, 40, 18, 24),
          new Pose(face * 1990, face < 0 ? 840 : 2040, 0, 0, 0, -face * 90));
    var cowl = pipe(HALL + "ROOF-COWL", "Fan cowl", PANEL, 1360, 15, 260);
    int number2 = 0;
    for (int x : new int[] {-900, 900})
      for (int offset : new int[] {-2175, -725, 725, 2175}) {
        String tag = "FAN-" + ++number2;
        s.part(code, tag + "-COWL", cowl, at(x, 2212, offset));
        fan(s, code, tag, "Roof cooler fan", 1310, 5, at(x, 2260, offset));
      }
    double takeoff = z + ROOF_TAKEOFF_Z;
    var middle = point(side * ROOF_X, ROOF_COIL_Y, takeoff);
    int height = ROOF_HEADER_Y + OUTLET;
    String pipes = code + "-COIL";
    s.assembly(roof, pipes, "Cooler connections", "PIPE_GROUP", Pose.ORIGIN);
    route(
        s,
        pipes,
        "WARM",
        BRANCH,
        WARM,
        point(side * ROOF_WARM_X, height, takeoff),
        point(side * ROOF_WARM_X, ROOF_COIL_Y, takeoff),
        middle);
    route(
        s,
        pipes,
        "COLD",
        BRANCH,
        COLD,
        middle,
        point(side * ROOF_COLD_X, ROOF_COIL_Y, takeoff),
        point(side * ROOF_COLD_X, height, takeoff));
  }

  private static void roofHeaders(Station s, String roof, int side) {
    String code = roof + "-HEADERS";
    s.assembly(roof, code, "Roof headers", "HEADER", Pose.ORIGIN);
    double bend = MAIN.bend();
    var warmStart = point(side * ROOF_WARM_X, ROOF_HEADER_Y, PUMP_Z + bend);
    var coldStart = point(side * ROOF_COLD_X, ROOF_HEADER_Y, END - 100);
    var warm = new double[COOLERS];
    var cold = new double[COOLERS];
    for (int i = 0; i < COOLERS; i++) {
      warm[i] = coolerCentre(COOLERS - i) + ROOF_TAKEOFF_Z - warmStart.z();
      cold[i] = coldStart.z() - coolerCentre(i + 1) - ROOF_TAKEOFF_Z;
    }
    var warmEnd = point(side * ROOF_WARM_X, ROOF_HEADER_Y, END - 100);
    header(s, code, "WARM", WARM, warmStart, warmEnd, UP, warm);
    cap(s, code, "WARM-CAP", WARM, warmEnd, FRONTWARDS);
    var coldEnd = point(side * ROOF_COLD_X, ROOF_HEADER_Y, COLD_END + bend);
    header(s, code, "COLD", COLD, coldStart, coldEnd, UP, cold);
    cap(s, code, "COLD-CAP", COLD, coldStart, FRONTWARDS);
    route(
        s,
        code,
        "DOWNPIPE",
        MAIN,
        COLD,
        coldEnd,
        point(side * ROOF_COLD_X, ROOF_HEADER_Y, COLD_END),
        point(side * ROOF_COLD_X, HEADER_Y, COLD_END),
        point(side * COLD_X, HEADER_Y, COLD_END),
        point(side * COLD_X, HEADER_Y, COLD_END + bend));
    for (int i = 0; i < BAYS - 2; i++)
      for (int x : new int[] {ROOF_COLD_X, ROOF_WARM_X})
        s.part(
            code,
            "SADDLE-" + (i + 1) + (x == ROOF_COLD_X ? "-COLD" : "-WARM"),
            saddle(ROOF_HEADER_Y - ROOF),
            new Pose(side * x, ROOF, coolerCentre(i + 1) - 1500, 0, 90, 0));
  }

  private static void railings(Station s, String roof, int side) {
    String code = roof + "-RAILING";
    s.assembly(roof, code, "Roof railing", "RAILING", Pose.ORIGIN);
    var post = DataCentreShell.handrail(1100);
    var rail = DataCentreShell.handrail(BAY);
    for (int line : new int[] {INNER_COLUMN - 50, HALF_WIDTH - 100}) {
      String tag = line < ROOF_X ? "INNER-" : "OUTER-";
      double x = side * line;
      for (int i = 0; i <= 3 * BAYS; i++)
        s.part(code, tag + "POST-" + i, post, new Pose(x, ROOF, FRONT - i * BAY / 3.0, 0, 0, 90));
      for (int i = 0; i < BAYS; i++)
        for (int height : new int[] {550, 1100})
          s.part(
              code,
              tag + "RAIL-" + height + "-" + i,
              rail,
              new Pose(x, ROOF + height, FRONT - i * BAY, 0, 90, 0));
    }
  }

  private static void pump(Station s, String hall, String code, int side) {
    s.assembly(hall, code, (side < 0 ? "West" : "East") + " pump station", "PUMP_GROUP", Pose.ORIGIN);
    double x = side * WARM_X, bend = MAIN.bend();
    var rearwards = point(0, 0, -1);
    route(
        s,
        code,
        "INLET",
        MAIN,
        WARM,
        point(x, HEADER_Y, WARM_END + bend),
        point(x, HEADER_Y, WARM_END),
        point(x, PUMP_AXIS, WARM_END),
        point(x, PUMP_AXIS, WARM_END - bend));
    var valve =
        reducer(
            s, code, "INLET-REDUCER", WARM, point(x, PUMP_AXIS, WARM_END - bend), rearwards, false);
    var spool = valve.plus(rearwards, 1000);
    Valves.inline(s, code, code + "-VALVE", valve.pose(), spool.pose(), WARM, 1);
    Pipework.run(
        s,
        code,
        code + "-SUCTION",
        WARM,
        spool.pose(),
        at(x, PUMP_AXIS, PUMP_Z + SUCTION + SEAL),
        1,
        false,
        true,
        0);
    String train = code + "-TRAIN";
    var ports = Equipment.pump(s, code, train, new Pose(x, BASE, PUMP_Z, 0, 90, 0));
    Pipework.hardware(s, train, train + "-J-IN", ports.suction(), 20, 20);
    Pipework.hardware(s, train, train + "-J-OUT", ports.discharge(), 20, 20);
    var riser = point(x, PUMP_OUTLET + SEAL + 200, PUMP_Z);
    Pipework.run(
        s,
        code,
        code + "-DISCHARGE",
        WARM,
        at(x, PUMP_OUTLET + SEAL, PUMP_Z),
        riser.pose(),
        1,
        true,
        false,
        0);
    var top = reducer(s, code, "OUTLET-REDUCER", WARM, riser, UP, true);
    route(
        s,
        code,
        "RISER",
        MAIN,
        WARM,
        top,
        point(x, ROOF_HEADER_Y, PUMP_Z),
        point(side * ROOF_WARM_X, ROOF_HEADER_Y, PUMP_Z),
        point(side * ROOF_WARM_X, ROOF_HEADER_Y, PUMP_Z + bend));
  }
}
