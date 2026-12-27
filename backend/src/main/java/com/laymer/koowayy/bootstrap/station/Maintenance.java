package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

/** Maintenance bay, millimetres. Bench and stands face the pumps, with racks behind them. */
final class Maintenance {
  private static final String BENCH = "MA-701";
  private static final int TOP = 900;
  private static final int FOOT = 12;
  private static final Stock CAP =
      Stock.generated(
          "MA-BLIND-DN100",
          "DN100 protective blind flange",
          "STEEL",
          220,
          220,
          20,
          5.7,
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

  private Maintenance() {}

  static void install(Station s) {
    s.assembly(Layout.MAINTENANCE, BENCH, "Maintenance bench", "WORKBENCH", at(-12000, 0, 8100));
    frame(s, BENCH, 1800, 800, TOP);
    // Hub underside at (-12300,900,8100), eye up. The eight J-101 bolt tips rest on the top.
    s.part(BENCH, "IMPELLER", Equipment.impeller(), at(-300, TOP, 0));
    Pipework.joint(s, BENCH, "J-101", at(300, TOP + 45, 0));
    stand(s, Layout.MAINTENANCE, "MA-702", -10100);
    stand(s, Layout.MAINTENANCE, "MA-703", -9300);
    rack(s, Layout.MAINTENANCE, "MA-704", -14500);
    rack(s, Layout.MAINTENANCE, "MA-705", -8250);
  }

  static void stand(Station s, String system, String code, int x) {
    s.assembly(system, code, "Valve storage stand", "STAND", at(x, 0, 7900));
    Equipment.mountingPlate(s, code, "FOOT", 0, 0, 0, 380, 380, FOOT, 300, 300, 120);
    s.part(code, "POST", box(580, 100, 100), new Pose(0, FOOT, 0, 0, 0, 90));
    s.part(code, "TABLE", box(300, 300, 40), at(-150, FOOT + 600, 0));
    // The lower blind rests on a central pad, leaving the nuts and bolt tails clear.
    s.part(code, "PAD", box(96, 96, 40), at(-48, FOOT + 640, 0));
    String spare = code + "-VALVE";
    s.assembly(
        code, spare, "Spare DN100 isolation valve", "SPARE_VALVE", at(0, FOOT + 660 + 22, 0));
    s.part(spare, "BODY", Valves.BODY, Pose.ORIGIN);
    s.part(spare, "WHEEL", Valves.WHEEL, new Pose(148, 115, 0, 0, 0, -90));
    Pipework.hardware(s, spare, spare + "-IN", at(0, -2, 0), 20, 20);
    s.part(spare, "LOWER", CAP, at(0, -2, 0));
    Pipework.hardware(s, spare, spare + "-OUT", at(0, 230, 0), 20, 20);
    s.part(spare, "UPPER", CAP, new Pose(0, 232, 0, 180, 0, 0));
  }

  static void rack(Station s, String system, String code, int x) {
    s.assembly(system, code, "DN100 parts rack", "PARTS_RACK", at(x, 0, 9200));
    frame(s, code, 1500, 500, 400, 950, 1500);
    // Heavy flanges below, complete gasket and bolt sets at working height, seals above.
    for (int i = 0; i < 4; i++) {
      int centre = (2 * i - 3) * 170;
      s.part(code, "FLANGE-" + i, Pipework.FLANGE, at(centre, 420, 0));
      s.part(code, "SEAL-" + i, Pipework.GASKET, at(centre, 1500, 0));
    }
    kit(s, code, code + "-KIT-A", -350);
    kit(s, code, code + "-KIT-B", 350);
  }

  private static void kit(Station s, String parent, String code, int x) {
    s.assembly(parent, code, "DN100 flange fastener kit", "FASTENER_KIT", at(x, 950, 0));
    s.part(code, "GASKET", Pipework.GASKET, at(-120, 0, 0));
    // Bolts stand on their heads. Two washers rest on each head and a nut retains them.
    for (int i = 0; i < 8; i++) {
      int dx = 30 + 50 * (i % 4);
      int dz = i < 4 ? -25 : 25;
      s.part(code, "B" + i, Pipework.BOLT, new Pose(dx, 10, dz, 180, 0, 0));
      s.part(code, "W1-" + i, Pipework.WASHER, at(dx, 10, dz));
      s.part(code, "W2-" + i, Pipework.WASHER, at(dx, 13, dz));
      s.part(code, "N" + i, Pipework.NUT, at(dx, 60, dz));
    }
  }

  /** Welded square-tube frames with hollow shelf panels between the four anchored posts. */
  static void frame(Station s, String code, int length, int depth, int... levels) {
    int height = levels[levels.length - 1];
    var post = box(height - FOOT, 50, 50);
    int index = 0;
    for (int side : new int[] {-1, 1}) {
      int z = side * (depth / 2 - 25);
      for (int end : new int[] {-1, 1}) {
        int x = end * (length / 2 + 25);
        String tag = "LEG-" + ++index;
        Equipment.mountingPlate(s, code, tag + "-FOOT", x, 0, z, 160, 160, FOOT, 110, 110, 120);
        s.part(code, tag, post, new Pose(x, FOOT, z, 0, 0, 90));
      }
      for (int y : levels) {
        s.part(
            code,
            (side < 0 ? "FRONT-" : "BACK-") + y,
            box(length, 50, 50),
            at(-length / 2, y - 65, z));
      }
    }
    for (int y : levels) {
      s.part(code, "SHELF-" + y, box(length, depth, 40), at(-length / 2, y - 20, 0));
    }
  }

  private static Stock box(int length, int width, int height) {
    double area = width * height - (width - 6) * (height - 6);
    return Stock.generated(
        "MA-BOX-" + length + "X" + width + "X" + height,
        "Welded steel box section",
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
            "widthMm",
            width,
            "heightMm",
            height,
            "webThicknessMm",
            3,
            "flangeThicknessMm",
            3));
  }
}
