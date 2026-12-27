package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

/** Synthetic exhibition model, millimetres. The open face looks towards the overview camera. */
final class NuclearLayout {
  static final String CONTAINMENT = "NPP-100",
      VESSEL = "NPP-200",
      STEAM = "NPP-300",
      TURBINE = "NPP-400",
      CONDENSER = "NPP-500",
      TOWERS = "NPP-600",
      WATER = "NPP-700",
      INSTRUMENTS = "NPP-800",
      STRUCTURE = "NPP-900",
      WORKSHOP = "NPP-1000";
  static final Pose ISLAND = new Pose(-17500, 0, 4500, 0, 45, 0);
  static final Pose HALL = at(12000, 0, 5000);

  private NuclearLayout() {}

  static void roots(Station s) {
    system(s, CONTAINMENT, "Containment building", ISLAND);
    system(s, VESSEL, "Reactor equipment", ISLAND);
    system(s, STEAM, "Steam generation equipment", ISLAND);
    system(s, TURBINE, "Turbine hall", HALL);
    system(s, CONDENSER, "Condensation equipment", HALL);
    system(s, TOWERS, "Cooling towers", Pose.ORIGIN);
    system(s, WATER, "Cooling water equipment", Pose.ORIGIN);
    system(s, INSTRUMENTS, "Instrumentation and auxiliaries", HALL);
    system(s, STRUCTURE, "Structural support", HALL);
    system(s, WORKSHOP, "Maintenance workshop", HALL);
  }

  private static void system(Station s, String code, String name, Pose location) {
    s.assembly(null, code, name, "SYSTEM", location);
  }

  static Stock slab(int x, int y, int z) {
    return Stock.generated(
        "MN-SLAB-" + x + "-" + y + "-" + z,
        "Reinforced foundation",
        "CONCRETE",
        x,
        z,
        y,
        (double) x * y * z * 2.4e-6,
        "concrete-slab",
        Map.of("lengthMm", x, "widthMm", z, "thicknessMm", y));
  }

  static Stock box(String tag, String name, String finish, int x, int y, int z) {
    return Stock.generated(
        "MN-" + tag,
        name,
        finish,
        x,
        z,
        y,
        (double) x * y * z * 1.6e-6,
        "box-enclosure",
        Map.of("lengthMm", x, "widthMm", z, "heightMm", y, "lidThicknessMm", Math.min(y / 4, 15)));
  }

  static Stock cover(String tag, String name, String finish, int diameter, int depth) {
    int wall = Math.min(35, depth / 4);
    return Stock.generated(
        "MN-" + tag,
        name,
        finish,
        diameter,
        diameter,
        depth,
        Math.PI * diameter * (diameter / 4.0 + depth) * wall * 7.85e-6,
        "round-cover",
        Map.of("outerDiameterMm", diameter, "depthMm", depth, "wallThicknessMm", wall));
  }

  static Stock course(
      String tag,
      String name,
      String material,
      int bottom,
      int top,
      int height,
      int wall,
      int sweep) {
    double span = Math.max(bottom, top);
    double volume = Math.PI * ((top + bottom) / 2.0 - wall) * wall * height * sweep / 360;
    return Stock.generated(
        "MN-" + tag,
        name,
        material,
        span,
        span * sweep / 360,
        height,
        volume * (material.equals("CONCRETE") ? 2.4e-6 : 7.85e-6),
        "shell-course",
        Map.of(
            "bottomDiameterMm",
            bottom,
            "topDiameterMm",
            top,
            "heightMm",
            height,
            "wallThicknessMm",
            wall,
            "sweepDegrees",
            sweep));
  }
}
