package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.DataCentreHall.BAY;
import static com.laymer.koowayy.bootstrap.station.DataCentreParts.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.List;
import java.util.Map;

/**
 * Two rows back to back around an enclosed hot aisle. Local origin on the raised floor in the
 * centre of the aisle. Racks draw cold air through the floor in front of them.
 */
final class DataCentreAisle {
  /** The blocks of racks extend from the central corridor to the outer corridors. */
  static final int INNER = 1000, OUTER = 7000;

  private static final int COLUMNS = 20, ROW = 1600, HOT = 1000, FACE = ROW + 600;
  private static final int CEILING = 3000;

  private static final Unit SWITCH = new Unit("SWITCH", "Network switch", "RETURN", 1, 460, 12, 1),
      COMPACT = new Unit("SERVER-1U", "Compact server", BEZEL, 1, 720, 8, 1),
      SERVER = new Unit("SERVER-2U", "Application server", BEZEL, 2, 750, 4, 3),
      STORAGE = new Unit("STORAGE-4U", "Storage array", "FRAME", 4, 800, 6, 4),
      BLADES = new Unit("BLADES-10U", "Blade enclosure", "STEEL", 10, 800, 8, 2),
      ACCELERATOR = new Unit("ACCELERATOR-8U", "Accelerator server", "SS316L", 8, 820, 4, 2);

  /** Equipment from the lowest unit upwards. Two switches occupy the highest units. */
  private record Loadout(String role, List<Unit> units) {}

  private static final Loadout COMPUTE =
          new Loadout(
              "Compute", List.of(BLADES, BLADES, SERVER, SERVER, SERVER, SERVER, BLADES)),
      TRAINING =
          new Loadout(
              "Accelerated computing",
              List.of(
                  ACCELERATOR, ACCELERATOR, ACCELERATOR, ACCELERATOR, STORAGE, SERVER, SERVER)),
      ARCHIVE =
          new Loadout(
              "Storage",
              List.of(
                  STORAGE, STORAGE, STORAGE, STORAGE, STORAGE, STORAGE, STORAGE, STORAGE, SERVER,
                  SERVER)),
      SERVICES =
          new Loadout(
              "Shared services",
              List.of(
                  STORAGE, STORAGE, ACCELERATOR, ACCELERATOR, SERVER, SERVER, SERVER, SERVER, COMPACT, COMPACT,
                  COMPACT, COMPACT, COMPACT, COMPACT, COMPACT, COMPACT));
  private static final List<Loadout> PATTERN =
      List.of(COMPUTE, TRAINING, COMPUTE, ARCHIVE, TRAINING, COMPUTE, TRAINING, SERVICES);

  private DataCentreAisle() {}

  static void install(Station s, String aisle) {
    int rack = 0;
    for (int side : new int[] {1, -1})
      for (int column = 0; column < COLUMNS; column++) {
        int x = x(column);
        var pose = new Pose(x, 0, side * ROW, 0, side * 90, 0);
        switch (column % 10) {
          case 4 -> cooler(s, aisle, aisle + "-C" + (column / 10 + (side > 0 ? 1 : 3)), pose);
          default -> {
            if (column == 9 || column == 10)
              panel(s, aisle, aisle + "-P" + (column - 8 + (side > 0 ? 0 : 2)), pose);
            else rack(s, aisle, ++rack, pose);
          }
        }
      }
    containment(s, aisle);
    floor(s, aisle);
    for (int side : new int[] {1, -1}) overhead(s, aisle, side);
    corridor(s, aisle);
  }

  /** Centre of a 600 mm position, counted from the west. */
  static int x(int column) {
    return column < COLUMNS / 2
        ? -OUTER + 300 + 600 * column
        : INNER + 300 + 600 * (column - COLUMNS / 2);
  }

  private static void rack(Station s, String aisle, int number, Pose pose) {
    String code = aisle + "-R" + (number < 10 ? "0" : "") + number;
    var loadout = PATTERN.get((number * 5 + number / 7) % PATTERN.size());
    s.assembly(aisle, code, "Rack " + number, "RACK", pose);
    s.properties(code, Map.of("role", loadout.role, "rackUnits", RACK_UNITS));
    fill(s, code, RACK_WIDTH, loadout.units);
  }

  /** A complete rack with a door, power strips, equipment and two switches. */
  static void fill(Station s, String code, int width, List<Unit> units) {
    s.part(code, "FRAME", DataCentreParts.rack(width), Pose.ORIGIN);
    s.part(
        code,
        "DOOR",
        sheet(HALL + "RACK-DOOR", "Rack rear door", RACK, 24, RACK_HEIGHT - 60, width - 16),
        at(RACK_DEPTH / 2.0 + 12, 30, 0));
    for (int side : new int[] {-1, 1})
      s.part(
          code,
          side < 0 ? "PDU-A" : "PDU-B",
          block(
              DETAIL + "PDU-" + (side < 0 ? "A" : "B"),
              "Power strip " + (side < 0 ? "A" : "B"),
              side < 0 ? "PUMP" : "SUPPLY",
              48,
              1800,
              56,
              1100),
          at(530, 200, side * (width / 2.0 - 60)));
    int position = 0;
    for (var unit : units) position = mount(s, code, position, unit);
    if (position < RACK_UNITS - 2) blank(s, code, position, RACK_UNITS - 2 - position);
    for (int unit = RACK_UNITS - 2; unit < RACK_UNITS; unit++) mount(s, code, unit, SWITCH);
  }

  private static void cooler(Station s, String aisle, String code, Pose pose) {
    s.assembly(aisle, code, "Row cooler " + code.substring(aisle.length() + 2), "COOLER", pose);
    s.part(
        code,
        "CABINET",
        cabinet(HALL + "ROW-COOLER", "Row cooler cabinet", "RETURN", 1160, RACK_HEIGHT, 592),
        at(10, 0, 0));
    s.part(
        code,
        "GRILLE",
        grille(DETAIL + "ROW-GRILLE", "Air outlet grille", PANEL, 1700, 500, 18, 14, 30),
        new Pose(-588, 120, 0, 0, 0, 90));
    s.part(
        code,
        "DISPLAY",
        cabinet(DETAIL + "DISPLAY", "Cooler display", GLASS, 16, 130, 220),
        at(-578, 1930, 0));
  }

  private static void panel(Station s, String aisle, String code, Pose pose) {
    s.assembly(
        aisle, code, "Power panel " + code.substring(aisle.length() + 2), "SWITCHBOARD", pose);
    s.part(
        code,
        "CABINET",
        cabinet(HALL + "POWER-PANEL", "Power panel cabinet", "FRAME", 1160, RACK_HEIGHT, 592),
        at(10, 0, 0));
    s.part(
        code,
        "BREAKERS",
        chassis("BREAKERS-28", "Circuit breaker panel", PANEL, 500, 460, 1350, 40, 2, 14),
        at(-570, 330, 0));
    s.part(
        code,
        "METER",
        cabinet(DETAIL + "METER", "Power meter", GLASS, 16, 170, 260),
        at(-578, 1840, 0));
  }

  /** Keeps the warm exhaust between the rows and guides it upwards. */
  private static void containment(Station s, String aisle) {
    String code = aisle + "-HOT";
    s.assembly(aisle, code, "Hot aisle enclosure", "ENCLOSURE", Pose.ORIGIN);
    int height = CEILING - RACK_HEIGHT;
    var screen =
        sheet(HALL + "SCREEN", "Hot air screen", "SUPPLY", (OUTER - INNER) / 3.0 - 8, height, 20);
    for (int side : new int[] {-1, 1})
      for (int block = 0; block < 2; block++)
        for (int i = 0; i < 3; i++)
          s.part(
              code,
              "SCREEN-" + (side < 0 ? "N" : "S") + (3 * block + i + 1),
              screen,
              at((block == 0 ? -OUTER : INNER) + 2000 * i + 1000, RACK_HEIGHT, side * (HOT + 20)));
    int door = 0;
    for (int x : new int[] {-OUTER, -INNER, INNER, OUTER}) {
      double centre = x + (Math.abs(x) == OUTER ? 1 : -1) * Math.signum(x) * -30;
      door++;
      s.part(
          code,
          "DOOR-" + door + "-HEAD",
          sheet(HALL + "SCREEN-END", "Hot aisle door header", "SUPPLY", 40, height, 2 * HOT),
          at(centre, RACK_HEIGHT, 0));
      for (int side : new int[] {-1, 1}) {
        String tag = "DOOR-" + door + (side < 0 ? "-N" : "-S");
        s.part(
            code,
            tag,
            sheet(HALL + "AISLE-DOOR", "Hot aisle door", GLASS, 36, RACK_HEIGHT - 20, HOT - 6),
            at(centre, 10, side * HOT / 2.0));
        s.part(
            code,
            tag + "-HANDLE",
            bar(DETAIL + "HANDLE", "Door handle", "SS316L", 24, 420, 7850),
            new Pose(centre + Math.signum(x) * (Math.abs(x) == OUTER ? 1 : -1) * 34, 850, side * 90, 0, 0, 90));
      }
    }
  }

  private static void floor(Station s, String aisle) {
    String code = aisle + "-FLOOR";
    s.assembly(aisle, code, "Floor panels", "FLOOR", Pose.ORIGIN);
    int width = OUTER - INNER;
    var deck = sheet(SITE + "FLOOR", "Raised floor deck", TILE, width, 20, 2 * FACE);
    var stand = sheet(HALL + "FLOOR-STAND", "Rack floor panel", TILE, width, 30, 1200);
    var vent = grille(DETAIL + "FLOOR-VENT", "Ventilated floor tile", "ZINC", 996, 596, 30, 8, 22);
    var hot = sheet(DETAIL + "FLOOR-TILE", "Floor tile", TILE, 1196, 30, 996);
    var corridor = sheet(DETAIL + "FLOOR-TILE", "Floor tile", TILE, 996, 30, BAY / 5.0 - 4);
    var outer = sheet(DETAIL + "FLOOR-TILE", "Floor tile", TILE, 1146, 30, BAY / 5.0 - 4);
    int tile = 0, grating = 0;
    for (int block : new int[] {-1, 1}) {
      String tag = block < 0 ? "WEST" : "EAST";
      s.part(code, "DECK-" + tag, deck, at(block * (INNER + OUTER) / 2.0, -50, 0));
      for (int side : new int[] {-1, 1}) {
        s.part(
            code,
            "STAND-" + tag + (side < 0 ? "-N" : "-S"),
            stand,
            at(block * (INNER + OUTER) / 2.0, -30, side * ROW));
        for (int i = 0; i < 10; i++)
          s.part(
              code,
              "VENT-" + ++grating,
              vent,
              new Pose(
                  block * (INNER + 300 + 600 * i), 0, side * FACE + (side < 0 ? -2 : 998), 0, 90, 0));
        for (int i = 0; i < 5; i++)
          s.part(
              code,
              "TILE-" + ++tile,
              hot,
              at(block * (INNER + 600 + 1200 * i), -30, side * HOT / 2.0));
      }
      for (int i = 0; i < 5; i++) {
        double z = (i - 2) * BAY / 5.0;
        s.part(code, "TILE-" + ++tile, corridor, at(block * INNER / 2.0, -30, z));
        for (int j = 0; j < 2; j++)
          s.part(code, "TILE-" + ++tile, outer, at(block * (OUTER + 575 + 1150 * j), -30, z));
      }
    }
  }

  /** Data cables run above the rear of a row, optical fibre and power above its front. */
  private static void overhead(Station s, String aisle, int side) {
    String code = aisle + (side > 0 ? "-OVERHEAD-S" : "-OVERHEAD-N");
    s.assembly(aisle, code, "Overhead services", "SERVICES", new Pose(0, 0, side * ROW, 0, side * 90, 0));
    // In this frame the row runs along Z, with its front towards −X.
    int ladderX = 290, ladderY = 2500, runnerX = -60, busY = 2770, section = OUTER / 2;
    for (int i = 0; i < 4; i++) {
      double z = -OUTER + i * section;
      s.part(code, "LADDER-" + (i + 1), tray(300, section), new Pose(ladderX, ladderY, z, 0, -90, 0));
      s.part(
          code,
          "RUNNER-" + (i + 1),
          beam(DETAIL + "RUNNER", "Fibre duct", "GUARD", "U", section, 100, 140, 4),
          new Pose(runnerX, 2700, z, -90, 0, -90));
      for (int feed = 0; feed < 2; feed++)
        s.part(
            code,
            (feed == 0 ? "BUS-A-" : "BUS-B-") + (i + 1),
            beam(
                DETAIL + (feed == 0 ? "BUS-A" : "BUS-B"),
                "Busway " + (feed == 0 ? "A" : "B"),
                feed == 0 ? "PUMP" : "SUPPLY",
                "BOX",
                section,
                90,
                140,
                4),
            new Pose(busX(feed), busY, z, 0, -90, 0));
    }
    String[] colours = {CABLE, "RETURN", CABLE, DARK};
    for (int i = 0; i < colours.length; i++)
      s.part(
          code,
          "BUNDLE-" + (i + 1),
          cable(
              DETAIL + "BUNDLE-" + colours[i],
              "Data cable bundle",
              colours[i],
              42,
              2.0 * OUTER - 200),
          new Pose(ladderX - 90 + 60 * i, ladderY + 15 + 21, -OUTER + 100, 0, -90, 0));
    for (int column = 0; column < COLUMNS; column++) {
      if (column % 10 == 4) continue;
      // The frame is turned, so that the row's columns run along −Z or +Z.
      double z = side * x(column);
      int feed = column % 2;
      if (column != 9 && column != 10)
        s.part(
            code,
            "DROP-" + (column + 1),
            cable(DETAIL + "DROP", "Data cable drop", CABLE, 30, ladderY - RACK_HEIGHT + 60),
            new Pose(ladderX, RACK_HEIGHT - 50, z, 0, 0, 90));
      s.part(
          code,
          "TAP-" + (column + 1),
          cabinet(DETAIL + "TAP", "Busway tap-off box", PANEL, 130, 160, 260),
          at(busX(feed), busY - 70 - 160, z));
      s.part(
          code,
          "WHIP-" + (column + 1),
          cable(DETAIL + "WHIP", "Power cable", DARK, 26, busY - 230 - RACK_HEIGHT),
          new Pose(busX(feed), RACK_HEIGHT, z, 0, 0, 90));
    }
    var upright = tube(DETAIL + "UPRIGHT", "Service support", "ZINC", 41, 700);
    var arm = tube(DETAIL + "ARM", "Service support arm", "ZINC", 41, 1090);
    int number = 0;
    for (int column : new int[] {0, 5, 9, 10, 15, 19}) {
      double z = side * x(column) + 150;
      number++;
      s.part(code, "SUPPORT-" + number + "-FRONT", upright, new Pose(-570, RACK_HEIGHT, z, 0, 0, 90));
      s.part(code, "SUPPORT-" + number + "-REAR", upright, new Pose(500, RACK_HEIGHT, z, 0, 0, 90));
      s.part(code, "SUPPORT-" + number + "-LOWER", arm, at(-590, ladderY - 21, z + 41));
      s.part(code, "SUPPORT-" + number + "-UPPER", arm, at(-590, busY + 70 + 21, z + 41));
    }
  }

  private static int busX(int feed) {
    return -260 - 200 * feed;
  }

  /** Main cable ladders above the central corridor, and the lights of the cold aisle in front. */
  private static void corridor(Station s, String aisle) {
    String code = aisle + "-CORRIDOR";
    s.assembly(aisle, code, "Corridor services", "SERVICES", Pose.ORIGIN);
    for (int side : new int[] {-1, 1}) {
      String tag = side < 0 ? "W" : "E";
      s.part(
          code,
          "FEEDER-" + tag,
          DataCentrePower.duct(side < 0 ? 0 : 1, BAY),
          new Pose(side * DataCentrePower.FEEDER_X, 2770, -BAY / 2.0, 0, -90, 0));
      for (int i = 0; i < 2; i++)
        s.part(
            code,
            "LADDER-" + tag + (i + 1),
            tray(450, BAY / 2),
            new Pose(side * 420, 3060, (i - 1) * BAY / 2.0, 0, -90, 0));
      for (int i = 0; i < 3; i++)
        s.part(
            code,
            "BUNDLE-" + tag + (i + 1),
            cable(
                DETAIL + "BUNDLE-" + (i == 1 ? "GUARD" : CABLE),
                "Data cable bundle",
                i == 1 ? "GUARD" : CABLE,
                60,
                BAY),
            new Pose(side * 420 + (i - 1) * 110, 3060 + 15 + 30, -BAY / 2.0, 0, -90, 0));
      for (int i = 0; i < 2; i++) {
        double x = side * (INNER + 1500 + 3000 * i);
        s.part(
            code,
            "LIGHT-" + tag + (i + 1),
            cabinet(DETAIL + "LIGHT", "Linear light", LIGHT, 2400, 70, 90),
            at(x, 3500, BAY / 2.0 - 20));
        for (int end : new int[] {-1, 1})
          s.part(
              code,
              "LIGHT-" + tag + (i + 1) + (end < 0 ? "-WIRE-W" : "-WIRE-E"),
              bar(DETAIL + "WIRE", "Suspension rod", "ZINC", 8, 3500, 7850),
              new Pose(x + end * 1000, 3570, BAY / 2.0 - 20, 0, 0, 90));
      }
    }
  }
}
