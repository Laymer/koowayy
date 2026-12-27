package com.laymer.koowayy.bootstrap.station;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** District plans use metres. Convert once at the boundary with the shared station generators. */
final class HarborParts {
  static final String WATER = "HC-WATER",
      GLASS = "HC-GLASS",
      LAWN = "HC-LAWN",
      BRICK = "HC-BRICK",
      STONE = "HC-STONE",
      WINDOW = "HC-WINDOW",
      COPPER = "HC-COPPER",
      ROAD = "HC-ROAD",
      STEEL = "HC-STEEL",
      SLATE = "HC-SLATE";

  private final Map<String, Stock> stock = new HashMap<>();
  final Station site;

  HarborParts(Station site) {
    this.site = site;
  }

  static int mm(double metres) {
    return (int) Math.round(metres * 1000);
  }

  static Pose at(double x, double y, double z) {
    return Pose.at(mm(x), mm(y), mm(z));
  }

  void assembly(
      String parent, String code, String name, String type, double x, double y, double z) {
    site.assembly(parent, code, name, type, at(x, y, z));
  }

  void major(
      String owner,
      String tag,
      String name,
      String finish,
      double x,
      double y,
      double z,
      double length,
      double height,
      double width) {
    box(owner, tag, "HC-L2-", name, finish, at(x, y, z), length, height, width);
  }

  void detail(
      String owner,
      String tag,
      String name,
      String finish,
      double x,
      double y,
      double z,
      double length,
      double height,
      double width) {
    box(owner, tag, "HC-L3-", name, finish, at(x, y, z), length, height, width);
  }

  /** A rectangular prism has its origin in the centre of its bottom face. */
  private void box(
      String owner,
      String tag,
      String level,
      String name,
      String finish,
      Pose pose,
      double length,
      double height,
      double width) {
    int l = mm(length), h = mm(height), w = mm(width);
    String code =
        level
            + name.toUpperCase(Locale.ROOT).replace(' ', '-')
            + "-"
            + finish
            + "-"
            + l
            + "X"
            + w
            + "X"
            + h;
    Stock item =
        stock.computeIfAbsent(
            code,
            key ->
                Stock.generated(
                    key,
                    name,
                    finish,
                    l,
                    w,
                    h,
                    // Approximate mass of a hollow construction envelope with a nominal skin.
                    2.0
                        * (l * (double) w + h * (double) (l + w))
                        * Math.min(20, Math.min(h, Math.min(w, l)) / 4.)
                        * 2.4e-6,
                    "concrete-slab",
                    Map.of("lengthMm", l, "widthMm", w, "thicknessMm", h)));
    site.part(owner, tag, item, pose);
  }

  /** Deck or suspension member centred on a straight line in the vertical YZ plane. */
  void span(
      String owner,
      String tag,
      String name,
      String finish,
      double x,
      double y1,
      double z1,
      double y2,
      double z2,
      double width,
      double thickness) {
    double angle = Math.atan2(y1 - y2, z2 - z1);
    var origin =
        new Pose(
            mm(x),
            mm((y1 + y2 - thickness * Math.cos(angle)) / 2),
            mm((z1 + z2 - thickness * Math.sin(angle)) / 2),
            Math.toDegrees(angle),
            0,
            0);
    box(owner, tag, "HC-L2-", name, finish, origin, width, thickness, Math.hypot(y2 - y1, z2 - z1));
  }

  /** Tapered steel elements, with the same hollow shell generator as the power station. */
  void shell(
      String owner,
      String tag,
      String code,
      String name,
      String finish,
      double x,
      double y,
      double z,
      double bottom,
      double top,
      double height) {
    int d0 = mm(bottom), d1 = mm(top), h = mm(height), wall = Math.min(100, Math.min(d0, d1) / 5);
    int d = Math.max(d0, d1);
    Stock item =
        stock.computeIfAbsent(
            "HC-L2-" + code,
            key ->
                Stock.generated(
                    key,
                    name,
                    finish,
                    d,
                    d,
                    h,
                    Math.PI * ((d0 + d1) / 2.0 - wall) * wall * h * 7.85e-6,
                    "shell-course",
                    Map.of(
                        "bottomDiameterMm",
                        d0,
                        "topDiameterMm",
                        d1,
                        "heightMm",
                        h,
                        "wallThicknessMm",
                        wall,
                        "sweepDegrees",
                        360)));
    site.part(owner, tag, item, at(x, y, z));
  }

  /** Four independently selectable bolts and washers seated in a drilled mounting plate. */
  void mount(String owner, String tag, double x, double y, double z) {
    Equipment.mountingPlate(site, owner, tag, mm(x), mm(y), mm(z), 740, 740, 40, 600, 600, 120);
  }
}
