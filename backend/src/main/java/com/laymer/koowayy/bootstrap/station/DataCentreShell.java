package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.DataCentreHall.*;
import static com.laymer.koowayy.bootstrap.station.DataCentreParts.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

/** Foundation, steel frame, cut-away walls and the raised floor of a hall. */
final class DataCentreShell {
  private static final int CHORD = 140, TRUSS = 1000, SEGMENTS = 10;
  private static final int DECK = 20, TILE_HEIGHT = 30;

  /** Panels per bay, and the lowest height at which the open side is cut. */
  private static final int PANELS = 3, CUT = 900;

  private DataCentreShell() {}

  static void install(Station s, String hall) {
    frame(s, hall, hall + "-FRAME");
    walls(s, hall, hall + "-WALLS");
    floor(s, hall, hall + "-FLOOR");
  }

  private static void frame(Station s, String hall, String code) {
    s.assembly(hall, code, "Steel frame", "STRUCTURE", Pose.ORIGIN);
    s.part(
        code,
        "SLAB",
        slab(SITE + "SLAB", "Hall foundation", 2 * HALF_WIDTH, BASE, 2 * FRONT + 800),
        Pose.ORIGIN);
    int post = EAVES - BASE - 30;
    var column =
        Stock.generated(
            SITE + "COLUMN-" + post,
            "Hall column",
            "FRAME",
            300,
            240,
            post,
            post * 0.0905,
            "steel-column",
            Map.of(
                "depthMm",
                300,
                "widthMm",
                240,
                "webThicknessMm",
                10,
                "flangeThicknessMm",
                16,
                "heightMm",
                post));
    double span = 2.0 * (INNER_COLUMN - 150), step = span / SEGMENTS;
    double brace = Math.hypot(step, TRUSS), slope = Math.toDegrees(Math.atan2(TRUSS, step));
    var chord = beam(SITE + "CHORD", "Roof truss chord", "FRAME", "BOX", span, CHORD, CHORD, 8);
    var web = tube(DETAIL + "BRACE", "Roof truss brace", "FRAME", 70, brace);
    var purlin = beam(DETAIL + "PURLIN", "Roof purlin", "FRAME", "I", BAY, 80, 140, 7);
    for (int i = 0; i <= BAYS; i++) {
      int z = FRONT - i * BAY;
      for (int x : new int[] {-OUTER_COLUMN, -INNER_COLUMN, INNER_COLUMN, OUTER_COLUMN}) {
        String tag = "COLUMN-" + i + (x < 0 ? "W" : "E") + (Math.abs(x) == INNER_COLUMN ? 1 : 2);
        Equipment.mountingPlate(s, code, tag + "-FOOT", x, BASE, z, 520, 420, 30, 440, 340, 180);
        s.part(code, tag, column, at(x, BASE + 30, z));
      }
      int bottom = EAVES - TRUSS - CHORD / 2;
      s.part(code, "CHORD-" + i + "-LOWER", chord, at(-span / 2, bottom, z));
      s.part(code, "CHORD-" + i + "-UPPER", chord, at(-span / 2, bottom + TRUSS, z));
      for (int j = 0; j < SEGMENTS; j++) {
        boolean rising = j % 2 == 0;
        s.part(
            code,
            "BRACE-" + i + "-" + j,
            web,
            new Pose(
                j * step - span / 2,
                bottom + (rising ? 0 : TRUSS),
                z,
                0,
                0,
                rising ? slope : -slope));
      }
      if (i < BAYS)
        for (int x : new int[] {-6700, -2900, 2900, 6700})
          s.part(
              code,
              "PURLIN-" + i + "-" + x,
              purlin,
              new Pose(x, bottom + TRUSS + CHORD / 2.0 + 70, z, 0, 90, 0));
    }
    var deck =
        panel(
            SITE + "ROOF",
            "Gallery roof deck",
            TILE,
            HALF_WIDTH - INNER_COLUMN + 150,
            ROOF - EAVES,
            BAY - 10);
    for (int side : new int[] {-1, 1})
      for (int i = 0; i < BAYS; i++)
        s.part(
            code,
            "ROOF-" + (side < 0 ? "W" : "E") + i,
            deck,
            at(side * (HALF_WIDTH + INNER_COLUMN - 150) / 2.0, EAVES, FRONT - (i + 0.5) * BAY));
  }

  /** The side towards the overview camera steps down to a low section. */
  private static void walls(Station s, String hall, String code) {
    s.assembly(hall, code, "Walls", "ENCLOSURE", Pose.ORIGIN);
    int full = EAVES - BASE, count = BAYS * PANELS;
    double width = (double) BAY / PANELS;
    for (int i = 0; i < count; i++) {
      double z = FRONT - (i + 0.5) * width;
      s.part(
          code,
          "WEST-" + (i + 1),
          panel(SITE + "WALL", "Insulated wall panel", PANEL, 120, full, width - 12),
          at(60 - HALF_WIDTH, BASE, z));
      int step = i - (count - 9);
      int height = step < 0 ? CUT : CUT + (step + 1) * (full - CUT) / 9;
      s.part(
          code,
          "EAST-" + (i + 1),
          panel(SITE + "WALL", "Insulated wall panel", PANEL, 120, height, width - 12),
          at(HALF_WIDTH - 60, BASE, z));
    }
    double rear = 2.0 * HALF_WIDTH / 12;
    for (int i = 0; i < 12; i++)
      s.part(
          code,
          "REAR-" + (i + 1),
          panel(SITE + "REAR", "Insulated wall panel", PANEL, rear - 12, full, 120),
          at((i + 0.5) * rear - HALF_WIDTH, BASE, -FRONT - 260));
  }

  /** The panels between the blocks of racks belong to the aisles. */
  private static void floor(Station s, String hall, String code) {
    s.assembly(hall, code, "Raised floor", "FLOOR", Pose.ORIGIN);
    int y = FLOOR - TILE_HEIGHT - DECK, length = AISLES * BAY;
    double middle = FRONT - length / 2.0;
    int corridor = FLOOR_EDGE - DataCentreAisle.OUTER;
    s.part(
        code,
        "DECK-MIDDLE",
        sheet(SITE + "FLOOR", "Raised floor deck", TILE, 2 * DataCentreAisle.INNER, DECK, length),
        at(0, y, middle));
    for (int side : new int[] {-1, 1})
      s.part(
          code,
          side < 0 ? "DECK-WEST" : "DECK-EAST",
          sheet(SITE + "FLOOR", "Raised floor deck", TILE, corridor, DECK, length),
          at(side * (FLOOR_EDGE - corridor / 2.0), y, middle));

    var post = pipe(DETAIL + "PEDESTAL", "Floor pedestal", "ZINC", 32, 3, y - BASE - 8);
    var foot = sheet(DETAIL + "PEDESTAL-FOOT", "Pedestal foot", "ZINC", 110, 8, 110);
    int spacing = BAY / 5, number = 0;
    for (int side : new int[] {-1, 1})
      for (int i = 0; i <= length / spacing; i++)
        pedestal(s, code, ++number, foot, post, side * (FLOOR_EDGE - 60), FRONT - 60 - i * spacing);
    for (int i = 1; i < 15; i++)
      pedestal(
          s, code, ++number, foot, post, i * (FLOOR_EDGE - 60) * 2.0 / 15 - FLOOR_EDGE + 60, FRONT - 60);
    steps(s, code, code + "-STEPS", at(0, BASE, FRONT));
  }

  private static void pedestal(
      Station s, String code, int number, Stock foot, Stock post, double x, double z) {
    s.part(code, "PEDESTAL-" + number + "-FOOT", foot, at(x, BASE, Math.max(z, PARTITION + 60)));
    s.part(code, "PEDESTAL-" + number, post, at(x, BASE + 8, Math.max(z, PARTITION + 60)));
  }

  /** Three rises from the foundation to the raised floor, which lies behind them. */
  static void steps(Station s, String owner, String code, Pose pose) {
    s.assembly(owner, code, "Entrance steps", "STAIRCASE", pose);
    int rise = (FLOOR - BASE) / 3, going = 280, rail = 1000;
    var tread = grille(DETAIL + "TREAD", "Step grating", "ZINC", going, 1700, 30, 5, 12);
    for (int i = 1; i <= 2; i++)
      s.part(code, "TREAD-" + i, tread, new Pose(0, i * rise, (3 - i) * going, 0, 90, 0));
    int run = 2 * going - 60, climb = 2 * rise;
    double slope = Math.toDegrees(Math.atan2(climb, run));
    for (int side : new int[] {-1, 1}) {
      String tag = side < 0 ? "WEST" : "EAST";
      int x = side * 880;
      s.part(
          code,
          tag + "-SIDE",
          sheet(DETAIL + "STRINGER", "Step side plate", "FRAME", 12, climb, 2 * going),
          at(x, 0, going));
      s.part(code, tag + "-POST-1", handrail(rail + rise), new Pose(x, 0, run, 0, 0, 90));
      s.part(code, tag + "-POST-2", handrail(rail), new Pose(x, 3 * rise, 0, 0, 0, 90));
      s.part(
          code,
          tag + "-RAIL",
          handrail(Math.hypot(run, climb)),
          new Pose(x, rail + rise, run, 0, 90, slope));
    }
  }

  static Stock handrail(double length) {
    return bar(DETAIL + "RAIL", "Handrail", "GUARD", 42, length, 2900);
  }
}
