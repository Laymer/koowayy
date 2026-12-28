package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Stock.generated;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;

/**
 * Fictional data centre stock. Sizes in mm along X, Y and Z, masses from an average density in
 * kg/m³. Machines are built with their front towards −X.
 */
final class DataCentreParts {
  /** The prefix states from how far away a part is drawn. */
  static final String SITE = "DC-L1-", HALL = "DC-L2-", DETAIL = "DC-L3-";

  static final String RACK = "DC-RACK",
      BEZEL = "DC-BEZEL",
      PANEL = "DC-PANEL",
      TILE = "DC-TILE",
      GLASS = "DC-GLASS",
      LIGHT = "DC-LIGHT",
      DARK = "DC-DARK",
      CABLE = "DC-CABLE";

  private static final double STEEL = 7850;
  private static final double RACK_UNIT = 44.45;

  /** Mounting plane, lowest unit and rail position of the standard rack. */
  static final int RACK_DEPTH = 1200, RACK_WIDTH = 600, RACK_HEIGHT = 2200, RACK_UNITS = 42;

  private static final int RAIL_SPACING = 465, RAIL_INSET = 100, EAR = 3;
  private static final double SLOT = RACK_UNIT / 2;

  private DataCentreParts() {}

  private static String size(double... values) {
    var text = new StringBuilder();
    for (double value : values)
      text.append(text.isEmpty() ? "-" : "X")
          .append(
              BigDecimal.valueOf(value)
                  .setScale(2, RoundingMode.HALF_UP)
                  .stripTrailingZeros()
                  .toPlainString()
                  .replace('.', 'P'));
    return text.toString();
  }

  /** Plain rectangular block, centred on its underside. */
  static Stock block(
      String tag, String name, String finish, double x, double y, double z, double density) {
    return generated(
        tag + size(x, y, z),
        name,
        finish,
        x,
        z,
        y,
        x * y * z * density * 1e-9,
        "concrete-slab",
        Map.of("lengthMm", x, "widthMm", z, "thicknessMm", y));
  }

  static Stock slab(String tag, String name, double x, double y, double z) {
    return block(tag, name, "CONCRETE", x, y, z, 2400);
  }

  static Stock sheet(String tag, String name, String finish, double x, double y, double z) {
    return block(tag, name, finish, x, y, z, STEEL);
  }

  /** Insulated sandwich panel or framed tile. */
  static Stock panel(String tag, String name, String finish, double x, double y, double z) {
    return block(tag, name, finish, x, y, z, 380);
  }

  static Stock cabinet(String tag, String name, String finish, double x, double y, double z) {
    return generated(
        tag + size(x, y, z),
        name,
        finish,
        x,
        z,
        y,
        x * y * z * 320e-9,
        "box-enclosure",
        Map.of("lengthMm", x, "widthMm", z, "heightMm", y, "lidThicknessMm", Math.min(y / 8, 30)));
  }

  /** Rolled section along X. Height along Y, width along Z. */
  static Stock beam(
      String tag,
      String name,
      String finish,
      String section,
      double length,
      double width,
      double height,
      double wall) {
    double area =
        switch (section) {
          case "BOX" -> width * height - (width - 2 * wall) * (height - 2 * wall);
          case "I", "U" -> 2 * width * wall + (height - 2 * wall) * wall;
          default -> throw new IllegalArgumentException("Unexpected section " + section);
        };
    return generated(
        tag + size(length, height, width),
        name,
        finish,
        length,
        width,
        height,
        area * length * STEEL * 1e-9,
        "steel-beam",
        Map.of(
            "section",
            section,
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

  static Stock tube(String tag, String name, String finish, double width, double length) {
    return beam(tag, name, finish, "BOX", length, width, width, 3);
  }

  /** Round bar or cable bundle along X. */
  static Stock bar(
      String tag, String name, String finish, double diameter, double length, double density) {
    return generated(
        tag + size(diameter, length),
        name,
        finish,
        length,
        diameter,
        diameter,
        Math.PI / 4 * diameter * diameter * length * density * 1e-9,
        "railing-segment",
        Map.of("lengthMm", length, "outerDiameterMm", diameter));
  }

  static Stock cable(String tag, String name, String finish, double diameter, double length) {
    return bar(tag, name, finish, diameter, length, 2600);
  }

  /** Open tube along Y. */
  static Stock pipe(
      String tag, String name, String finish, double diameter, double wall, double length) {
    return generated(
        tag + size(diameter, length),
        name,
        finish,
        diameter,
        diameter,
        length,
        Math.PI * (diameter - wall) * wall * length * STEEL * 1e-9,
        "straight-pipe",
        Map.of("outerDiameterMm", diameter, "wallThicknessMm", wall, "lengthMm", length));
  }

  static Stock cover(String tag, String name, String finish, double diameter, double depth) {
    double wall = Math.min(5, depth / 5);
    return generated(
        tag + size(diameter, depth),
        name,
        finish,
        diameter,
        diameter,
        depth,
        Math.PI * diameter * (diameter / 4 + depth) * wall * STEEL * 1e-9,
        "round-cover",
        Map.of("outerDiameterMm", diameter, "depthMm", depth, "wallThicknessMm", wall));
  }

  /** Bars along Z, repeated along X, with their visible side at Y = 0. */
  static Stock grille(
      String tag,
      String name,
      String finish,
      double depth,
      double width,
      int thickness,
      int bar,
      int bars) {
    return generated(
        tag + size(depth, width, bars),
        name,
        finish,
        depth,
        width,
        thickness,
        (double) bar * thickness * (bars * (width - 2 * bar) + 2 * depth) * STEEL * 1e-9,
        "stair-tread",
        Map.of(
            "depthMm",
            depth,
            "widthMm",
            width,
            "thicknessMm",
            thickness,
            "barWidthMm",
            bar,
            "barCount",
            bars));
  }

  static Stock fan(String name, String finish, int diameter, int height, int blades) {
    int hub = diameter / 4;
    return generated(
        DETAIL + "FAN" + size(diameter, height, blades),
        name,
        finish,
        diameter,
        diameter,
        height,
        diameter * diameter * 1.9e-5,
        "fan-rotor",
        Map.of(
            "outerDiameterMm",
            diameter,
            "hubDiameterMm",
            hub,
            "boreDiameterMm",
            40,
            "heightMm",
            height,
            "ringThicknessMm",
            10,
            "bladePitchDegrees",
            28,
            "bladeCount",
            blades));
  }

  static Stock tray(int width, int length) {
    int rungs = Math.round(length / 300f);
    return generated(
        DETAIL + "TRAY" + size(width, length),
        "Cable ladder " + width + " mm",
        "ZINC",
        length,
        width,
        80,
        (2 * 80 * 3 * (double) length + rungs * 30 * 15 * (double) width) * STEEL * 1e-9,
        "cable-tray",
        Map.of(
            "widthMm",
            width,
            "heightMm",
            80,
            "lengthMm",
            length,
            "thicknessMm",
            3,
            "rungWidthMm",
            30,
            "rungHeightMm",
            15,
            "rungCount",
            rungs));
  }

  /** 42 rack units with the front rails 100 mm behind the front. */
  static Stock rack(int width) {
    return generated(
        HALL + "RACK-42U-" + width,
        "Rack frame 42U × " + width + " mm",
        RACK,
        RACK_DEPTH,
        width,
        RACK_HEIGHT,
        96 + width / 20.0,
        "rack-frame",
        Map.of(
            "widthMm",
            width,
            "depthMm",
            RACK_DEPTH,
            "heightMm",
            RACK_HEIGHT,
            "postWidthMm",
            40,
            "railSpacingMm",
            RAIL_SPACING,
            "railWidthMm",
            16,
            "railInsetMm",
            RAIL_INSET,
            "unitCount",
            RACK_UNITS));
  }

  /** A unit with drive bays for a 19-inch rack. */
  record Unit(String tag, String name, String finish, int units, int depth, int columns, int rows) {
    double height() {
      return Math.floor(units * RACK_UNIT) - 2;
    }

    Stock stock() {
      return chassis(tag, name + " " + units + "U", finish, 482, 440, height(), depth, columns, rows);
    }
  }

  static Stock chassis(
      String tag,
      String name,
      String finish,
      int width,
      int body,
      double height,
      int depth,
      int columns,
      int rows) {
    return generated(
        DETAIL + tag,
        name,
        finish,
        depth + 30,
        width,
        height,
        body * height * depth * 720e-9,
        "server-chassis",
        Map.ofEntries(
            Map.entry("widthMm", width),
            Map.entry("bodyWidthMm", body),
            Map.entry("heightMm", height),
            Map.entry("depthMm", depth),
            Map.entry("bezelDepthMm", 30),
            Map.entry("earThicknessMm", EAR),
            Map.entry("slotSpacingMm", width - 17),
            Map.entry("slotHeightMm", 7),
            Map.entry("slotOffsetMm", SLOT),
            Map.entry("bayColumnCount", columns),
            Map.entry("bayRowCount", rows)));
  }

  private static final Stock SCREW =
      generated(
          "DC-SCREW-M6-20",
          "Rack screw M6 × 20",
          "ZINC",
          10,
          10,
          26,
          0.007,
          "socket-screw",
          Map.of(
              "threadDiameterMm",
              6,
              "lengthMm",
              20,
              "threadLengthMm",
              20,
              "pitchMm",
              1,
              "headDiameterMm",
              10,
              "headHeightMm",
              6,
              "socketAcrossFlatsMm",
              5,
              "socketDepthMm",
              3));

  /** Mounts a unit in a rack and returns the next free position. Units count from zero. */
  static int mount(Station s, String rack, int position, Unit unit) {
    double y = (RACK_HEIGHT - RACK_UNITS * RACK_UNIT) / 2 + position * RACK_UNIT;
    int x = RAIL_INSET - RACK_DEPTH / 2;
    String tag = "U" + (position < 9 ? "0" : "") + (position + 1);
    s.part(rack, tag, unit.stock(), Pose.at(x, y, 0));
    for (int side : new int[] {-1, 1})
      s.part(
          rack,
          tag + (side < 0 ? "-L" : "-R"),
          SCREW,
          new Pose(x - EAR, y + SLOT, side * RAIL_SPACING / 2.0, 0, 0, 90));
    return position + unit.units();
  }

  /** Closes unused units, so that cold air cannot bypass the equipment. */
  static void blank(Station s, String rack, int position, int units) {
    double y = (RACK_HEIGHT - RACK_UNITS * RACK_UNIT) / 2 + position * RACK_UNIT;
    s.part(
        rack,
        "BLANK-" + (position + 1),
        sheet(DETAIL + "BLANK", "Blanking panel " + units + "U", RACK, 2, units * RACK_UNIT - 2, 482),
        Pose.at(RAIL_INSET - RACK_DEPTH / 2.0 - 1, y, 0));
  }
}
