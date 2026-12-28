package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.DataCentreHall.*;
import static com.laymer.koowayy.bootstrap.station.DataCentreParts.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.List;
import java.util.Map;

/** Power, network and fire protection equipment behind the server room, on the foundation. */
final class DataCentrePower {
  /** Centre lines of the lineups from front to rear. */
  private static final int UPS_Z = -10800, BATTERY_Z = -14300, LOW_Z = -17900, TRANSFORMER_Z = -21500;

  private static final int MEDIUM_Z = -24800;
  private static final int DUCT_Y = 3500;

  /** The feeders pass the outer ends of the busways above the racks. */
  static final int FEEDER_X = DataCentreAisle.OUTER + 90;

  private static final Unit BATTERY = new Unit("BATTERY-8U", "Battery module", "RETURN", 8, 700, 2, 1),
      CORE = new Unit("CORE-9U", "Core switch", "FRAME", 9, 700, 1, 8),
      PATCH = new Unit("PATCH-1U", "Patch panel", PANEL, 1, 120, 12, 1);

  private DataCentrePower() {}

  static void install(Station s, String hall) {
    partition(s, hall, hall + "-PARTITION");
    String power = hall + "-POWER";
    s.assembly(hall, power, "Power room", "ELECTRICAL", Pose.ORIGIN);
    int number = 0;
    for (int i = 0; i < 6; i++)
      for (int side : new int[] {-1, 1}) ups(s, power, ++number, side * (1200 + 1200 * i));
    number = 0;
    for (int i = 0; i < 8; i++)
      for (int side : new int[] {-1, 1}) switchgear(s, power, ++number, side * (1050 + 900 * i));
    number = 0;
    for (int x : new int[] {-6300, -2100, 2100, 6300}) transformer(s, power, ++number, x);
    for (int i = 0; i < 10; i++) medium(s, power, i + 1, 900 * i - 4050);
    ducts(s, power, power + "-DUCTS");
    batteries(s, hall, hall + "-BATTERY");
    network(s, hall, hall + "-NETWORK");
    fire(s, hall, hall + "-FIRE");
  }

  /** Low section of the wall between the rooms, with a full-height door. */
  private static void partition(Station s, String hall, String code) {
    s.assembly(hall, code, "Partition wall", "ENCLOSURE", at(0, BASE, PARTITION - 80));
    int opening = 1100, length = FLOOR_EDGE + 250 - opening;
    for (int side : new int[] {-1, 1}) {
      String tag = side < 0 ? "WEST" : "EAST";
      s.part(
          code,
          tag + "-WALL",
          panel(SITE + "PARTITION", "Partition panel", PANEL, length, 1700, 120),
          at(side * (opening + length / 2.0), 0, 0));
      s.part(
          code,
          tag + "-POST",
          tube(HALL + "DOOR-POST", "Door post", "FRAME", 100, 2900),
          new Pose(side * (opening - 50), 0, 0, 0, 0, 90));
      s.part(
          code,
          tag + "-LEAF",
          sheet(HALL + "ROOM-DOOR", "Security door", GLASS, 1040, 2200, 50),
          at(side * 525, 600, 0));
      s.part(
          code,
          tag + "-HANDLE",
          bar(DETAIL + "HANDLE", "Door handle", "SS316L", 24, 420, 7850),
          new Pose(side * 90, 1450, 45, 0, 0, 90));
    }
    s.part(
        code,
        "LINTEL",
        tube(HALL + "DOOR-LINTEL", "Door lintel", "FRAME", 100, 2.0 * opening),
        at(-opening, 2950, 0));
    s.part(
        code,
        "READER",
        cabinet(DETAIL + "READER", "Access reader", DARK, 90, 160, 40),
        at(opening + 150, 1500, 80));
    DataCentreShell.steps(s, code, code + "-STEPS", new Pose(0, 0, -60, 0, 180, 0));
  }

  private static void ups(Station s, String power, int number, int x) {
    String code = power + "-UPS-" + number;
    s.assembly(power, code, "UPS " + number, "UPS", new Pose(x, BASE, UPS_Z, 0, 90, 0));
    s.part(
        code, "CABINET", cabinet(HALL + "UPS", "UPS cabinet", PANEL, 1000, 2100, 1190), Pose.ORIGIN);
    for (int i = 0; i < 3; i++)
      s.part(
          code,
          "MODULE-" + (i + 1),
          chassis("UPS-MODULE", "UPS power module", DARK, 1040, 980, 230, 60, 4, 1),
          at(-500, 960 + 255 * i, 0));
    s.part(
        code,
        "GRILLE",
        grille(DETAIL + "UPS-GRILLE", "Cabinet air grille", "FRAME", 660, 1000, 16, 14, 14),
        new Pose(-514, 160, 0, 0, 0, 90));
    s.part(
        code, "DISPLAY", cabinet(DETAIL + "METER", "Power meter", GLASS, 16, 170, 260), at(-506, 1800, 300));
  }

  private static void switchgear(Station s, String power, int number, int x) {
    String code = power + "-LV-" + number;
    s.assembly(
        power, code, "Low-voltage switchgear " + number, "SWITCHBOARD", new Pose(x, BASE, LOW_Z, 0, 90, 0));
    s.part(
        code,
        "CABINET",
        cabinet(HALL + "SWITCHGEAR", "Switchgear cabinet", "FRAME", 1100, 2300, 892),
        Pose.ORIGIN);
    for (int i = 0; i < 3; i++)
      s.part(
          code,
          "BREAKER-" + (i + 1),
          chassis("BREAKER", "Draw-out circuit breaker", PANEL, 760, 700, 470, 60, 2, 1),
          at(-550, 180 + 520 * i, 0));
    s.part(
        code, "METER", cabinet(DETAIL + "METER", "Power meter", GLASS, 16, 170, 260), at(-556, 1880, 0));
  }

  private static void medium(Station s, String power, int number, int x) {
    String code = power + "-MV-" + number;
    s.assembly(
        power,
        code,
        "Medium-voltage switchgear " + number,
        "SWITCHBOARD",
        new Pose(x, BASE, MEDIUM_Z, 0, 90, 0));
    s.part(
        code,
        "CABINET",
        cabinet(HALL + "SWITCHGEAR", "Switchgear cabinet", "PUMP", 1000, 2300, 892),
        Pose.ORIGIN);
    s.part(
        code,
        "BREAKER",
        chassis("BREAKER", "Draw-out circuit breaker", PANEL, 760, 700, 470, 60, 2, 1),
        at(-500, 700, 0));
    s.part(
        code, "METER", cabinet(DETAIL + "METER", "Power meter", GLASS, 16, 170, 260), at(-506, 1700, 0));
  }

  /** Cast resin transformer with three coils along Z behind a safety fence. */
  private static void transformer(Station s, String power, int number, int x) {
    String code = power + "-T" + number;
    s.assembly(power, code, "Transformer " + number, "TRANSFORMER", new Pose(x, BASE, TRANSFORMER_Z, 0, 90, 0));
    for (int offset : new int[] {-300, 300})
      s.part(
          code,
          offset < 0 ? "RAIL-FRONT" : "RAIL-REAR",
          beam(DETAIL + "SKID", "Base rail", "FRAME", "I", 2600, 120, 120, 9),
          new Pose(offset, 60, -1300, 0, -90, 0));
    var yoke = block(HALL + "YOKE", "Transformer yoke", "IRON", 340, 280, 2400, 7600);
    s.part(code, "YOKE-LOWER", yoke, at(0, 120, 0));
    s.part(code, "YOKE-UPPER", yoke, at(0, 1860, 0));
    int phase = 0;
    for (int z : new int[] {-780, 0, 780}) {
      phase++;
      s.part(
          code,
          "COIL-" + phase,
          pipe(HALL + "TRANSFORMER-COIL", "Cast resin coil", "SUPPLY", 740, 200, 1340),
          at(0, 460, z));
      s.part(
          code,
          "TERMINAL-" + phase,
          bar(DETAIL + "TERMINAL", "Coil terminal", "BRONZE", 40, 620, 8700),
          new Pose(-280, 1800, z, 0, 0, 90));
    }
    s.part(
        code,
        "BUSBAR",
        block(DETAIL + "BUSBAR", "Transformer busbar", "BRONZE", 60, 12, 1700, 8700),
        at(-280, 2420, 0));
    for (int side : new int[] {-1, 1})
      s.part(
          code,
          side < 0 ? "FENCE-1" : "FENCE-2",
          grille(DETAIL + "FENCE", "Safety fence", "GUARD", 1500, 1480, 20, 10, 16),
          new Pose(-900, 150, side * 745, 0, 0, 90));
    for (int z : new int[] {-1500, 0, 1500})
      s.part(
          code,
          "FENCE-POST-" + (z / 1500 + 2),
          tube(DETAIL + "FENCE-POST", "Fence post", "GUARD", 50, 1700),
          new Pose(-890, 0, z, 0, 0, 90));
  }

  static Stock duct(int feed, double length) {
    return beam(
        DETAIL + (feed == 0 ? "DUCT-A" : "DUCT-B"),
        "Busduct " + (feed == 0 ? "A" : "B"),
        feed == 0 ? "PUMP" : "SUPPLY",
        "BOX",
        length,
        180,
        160,
        4);
  }

  /** Transformers to switchgear to UPS, and from there to the feeders beside the aisles. */
  private static void ducts(Station s, String power, String code) {
    s.assembly(power, code, "Busducts", "SERVICES", Pose.ORIGIN);
    int cabinet = BASE + 2300, number = 0;
    for (int x : new int[] {-6300, -2100, 2100, 6300}) {
      int feed = x < 0 ? 0 : 1;
      String tag = "T" + ++number;
      double from = TRANSFORMER_Z + 280, to = LOW_Z;
      s.part(code, tag + "-RISE", duct(feed, DUCT_Y - BASE - 2432), new Pose(x, BASE + 2432, from, 0, 0, 90));
      s.part(code, tag + "-RUN", duct(feed, to - from + 180), new Pose(x, DUCT_Y + 80, from - 90, 0, -90, 0));
      s.part(code, tag + "-DROP", duct(feed, DUCT_Y - cabinet), new Pose(x, cabinet, to, 0, 0, 90));
    }
    for (int side : new int[] {-1, 1}) {
      int feed = side < 0 ? 0 : 1;
      String tag = side < 0 ? "A" : "B";
      double x = side * 4200, ups = BASE + 2100;
      s.part(code, tag + "-LV", duct(feed, DUCT_Y - cabinet), new Pose(x, cabinet, LOW_Z, 0, 0, 90));
      s.part(
          code, tag + "-LINK", duct(feed, UPS_Z - LOW_Z + 180), new Pose(x, DUCT_Y + 80, LOW_Z - 90, 0, -90, 0));
      s.part(code, tag + "-UPS", duct(feed, DUCT_Y - ups), new Pose(x, ups, UPS_Z, 0, 0, 90));
      double feeder = side * FEEDER_X, level = FLOOR + 2770;
      s.part(code, tag + "-RISE", duct(feed, level - 80 - ups), new Pose(feeder, ups, UPS_Z, 0, 0, 90));
      s.part(
          code,
          tag + "-FEEDER",
          duct(feed, PARTITION - UPS_Z + 90),
          new Pose(feeder, level, UPS_Z - 90, 0, -90, 0));
      for (int i = 0; i < 3; i++)
        for (int z : new int[] {UPS_Z, LOW_Z})
          s.part(
              code,
              "LADDER-" + tag + (i + 1) + (z == UPS_Z ? "-UPS" : "-LV"),
              tray(450, 2600),
              at(side * (4200 + 2600 * (i - 1)) - 1300, DUCT_Y + 500, z));
    }
  }

  private static void batteries(Station s, String hall, String code) {
    s.assembly(hall, code, "Battery room", "ELECTRICAL", Pose.ORIGIN);
    int number = 0;
    for (int i = 0; i < 6; i++)
      for (int side : new int[] {-1, 1}) {
        String rack = code + "-R" + ++number;
        s.assembly(
            code,
            rack,
            "Battery rack " + number,
            "RACK",
            new Pose(side * (1300 + 600 * i), BASE, BATTERY_Z, 0, 90, 0));
        s.part(rack, "FRAME", rack(RACK_WIDTH), Pose.ORIGIN);
        int position = 0;
        for (int j = 0; j < 5; j++) position = mount(s, rack, position, BATTERY);
        blank(s, rack, position, RACK_UNITS - position);
      }
  }

  /** Six wide racks in a cage beside the power room. Fronts face the middle of the hall. */
  private static void network(Station s, String hall, String code) {
    s.assembly(hall, code, "Network room", "NETWORK", Pose.ORIGIN);
    var units = List.of(CORE, CORE, CORE, PATCH, PATCH, PATCH, PATCH, PATCH, PATCH, CORE);
    for (int i = 0; i < 6; i++) {
      String rack = code + "-R" + (i + 1);
      s.assembly(
          code, rack, "Network rack " + (i + 1), "RACK", new Pose(-12500, BASE, -15000 - 800 * i, 0, 180, 0));
      DataCentreAisle.fill(s, rack, 800, units);
      for (int side : new int[] {-1, 1})
        s.part(
            rack,
            side < 0 ? "MANAGER-L" : "MANAGER-R",
            sheet(DETAIL + "MANAGER", "Cable manager", DARK, 90, 2000, 70),
            at(-520, 100, side * 300));
    }
    for (int i = 0; i < 4; i++)
      s.part(
          code,
          "CAGE-" + (i + 1),
          grille(DETAIL + "CAGE", "Security cage panel", "ZINC", 2300, 1560, 20, 8, 28),
          new Pose(-10320, BASE + 60, -14200 - 1600 * i, 0, 180, 90));
    for (int i = 0; i <= 4; i++)
      s.part(
          code,
          "CAGE-POST-" + (i + 1),
          tube(DETAIL + "CAGE-POST", "Cage post", "FRAME", 40, 2400),
          new Pose(-10330, BASE, -13400 - 1600 * i, 0, 0, 90));
    for (int i = 0; i < 2; i++)
      s.part(
          code,
          "LADDER-" + (i + 1),
          tray(450, 2600),
          new Pose(-12700, BASE + 2600, -19800 + 2600 * i, 0, -90, 0));
  }

  /** Inert gas cylinders and the pipes that release their contents into the server room. */
  private static void fire(Station s, String hall, String code) {
    s.assembly(hall, code, "Fire suppression", "FIRE_PROTECTION", Pose.ORIGIN);
    var cylinder =
        Stock.generated(
            HALL + "GAS-CYLINDER",
            "Inert gas cylinder",
            "SUPPLY",
            400,
            400,
            1750,
            118,
            "pressure-vessel",
            Map.of("outerDiameterMm", 400, "lengthMm", 1750, "headDepthMm", 120));
    var valve = pipe(DETAIL + "CYLINDER-VALVE", "Cylinder valve", "BRONZE", 80, 20, 150);
    int number = 0;
    for (int row = 0; row < 2; row++)
      for (int i = 0; i < 8; i++) {
        String tag = "CYLINDER-" + ++number;
        double x = 13850 - 520 * row, z = -14800 - 500 * i;
        s.part(code, tag, cylinder, at(x, BASE, z));
        s.part(code, tag + "-VALVE", valve, at(x, BASE + 1740, z));
      }
    for (int row = 0; row < 2; row++) {
      s.part(
          code,
          "MANIFOLD-" + (row + 1),
          bar(DETAIL + "GAS-PIPE", "Extinguishing gas pipe", "SUPPLY", 76, 4200, 5200),
          new Pose(13850 - 520 * row, BASE + 1928, -14600, 0, 90, 0));
      s.part(
          code,
          "RACK-" + (row + 1),
          beam(DETAIL + "CYLINDER-RAIL", "Cylinder rail", "FRAME", "BOX", 4200, 40, 60, 4),
          new Pose(13850 - 520 * row - 225, BASE + 1200, -14600, 0, 90, 0));
    }
    int level = 7740;
    for (int side : new int[] {-1, 1})
      for (int i = 0; i < AISLES; i++) {
        String tag = (side < 0 ? "W" : "E") + (i + 1);
        double x = side * 4000;
        s.part(
            code,
            "MAIN-" + tag,
            bar(DETAIL + "GAS-PIPE", "Extinguishing gas pipe", "SUPPLY", 76, BAY, 5200),
            new Pose(x, level, FRONT - i * BAY, 0, 90, 0));
        for (int j = 0; j < 2; j++) {
          double z = aisleCentre(i + 1) + (j == 0 ? 1600 : -1600);
          s.part(
              code,
              "DROP-" + tag + "-" + (j + 1),
              bar(DETAIL + "GAS-DROP", "Nozzle pipe", "SUPPLY", 34, 420, 5200),
              new Pose(x, level - 420, z, 0, 0, 90));
          s.part(
              code,
              "NOZZLE-" + tag + "-" + (j + 1),
              cover(DETAIL + "NOZZLE", "Gas nozzle", "BRONZE", 110, 60),
              new Pose(x, level - 380, z, 180, 0, 0));
        }
      }
  }
}
