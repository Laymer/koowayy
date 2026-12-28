package com.laymer.koowayy.bootstrap.station;

import java.util.Map;

/**
 * Welded chilled water routes in the owner's frame, in mm along the axes. Every pipe end meets a
 * neighbour, which the station inventory verifies.
 */
final class DataCentrePipes {
  /** Cold water is teal and warm water is red, as in the power station. */
  static final String COLD = "RETURN", WARM = "SUPPLY";

  record Size(String tag, double diameter, double wall, double bend) {}

  static final Size MAIN = new Size("DN250", 273, 6.3, 381);
  static final Size BRANCH = new Size("DN100", 114.3, 3.6, 150);

  /** Centre of a take-off to the ends of its header pipe and its branch. */
  static final int TEE = 200, OUTLET = 250;

  static final int REDUCER = 250;

  private DataCentrePipes() {}

  record Point(double x, double y, double z) {
    Point plus(Point direction, double distance) {
      return new Point(
          x + direction.x * distance, y + direction.y * distance, z + direction.z * distance);
    }

    /** Unit vector to another point on a line parallel to an axis. */
    Point towards(Point end) {
      double dx = end.x - x, dy = end.y - y, dz = end.z - z;
      double length = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
      if (length == 0 || Math.max(Math.abs(dx), Math.max(Math.abs(dy), Math.abs(dz))) != length)
        throw new IllegalArgumentException("Expected a route along the axes");
      return new Point(dx / length, dy / length, dz / length);
    }

    double distance(Point end) {
      return Math.abs(end.x - x) + Math.abs(end.y - y) + Math.abs(end.z - z);
    }

    Point cross(Point o) {
      return new Point(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x);
    }

    Pose pose() {
      return Pose.at(x, y, z);
    }
  }

  static Point point(double x, double y, double z) {
    return new Point(x, y, z);
  }

  /** Turns local +Y towards one axis and local +X towards another. */
  static Pose oriented(Point at, Point up, Point right) {
    var side = right.cross(up);
    // XYZ Euler angles of the matrix with the columns right, up and side.
    double ry = Math.asin(Math.clamp(side.x, -1, 1));
    boolean level = Math.abs(side.x) < 0.5;
    double rx = level ? Math.atan2(-side.y, side.z) : Math.atan2(up.z, up.y);
    double rz = level ? Math.atan2(-up.x, right.x) : 0;
    return new Pose(
        at.x,
        at.y,
        at.z,
        Math.toDegrees(rx) + 0.0,
        Math.toDegrees(ry) + 0.0,
        Math.toDegrees(rz) + 0.0);
  }

  private static Pose along(Point at, Point direction) {
    return oriented(at, direction, direction.y == 0 ? new Point(0, 1, 0) : new Point(1, 0, 0));
  }

  static void straight(
      Station s, String owner, String tag, Size size, String finish, Point from, Point to) {
    s.part(
        owner,
        tag,
        DataCentreParts.pipe(
            "DC-PIPE-" + finish,
            size.tag + " chilled water pipe",
            finish,
            size.diameter,
            size.wall,
            from.distance(to)),
        along(from, from.towards(to)));
  }

  /** Replaces every corner by an elbow. */
  static void route(
      Station s, String owner, String tag, Size size, String finish, Point... corners) {
    var from = corners[0];
    for (int i = 1; i < corners.length; i++) {
      var direction = corners[i - 1].towards(corners[i]);
      boolean last = i == corners.length - 1;
      var end = last ? corners[i] : corners[i].plus(direction, -size.bend);
      if (from.distance(end) > 0) straight(s, owner, tag + "-" + i, size, finish, from, end);
      if (last) return;
      from = elbow(s, owner, tag + "-BEND-" + i, size, finish, corners[i], direction, corners[i + 1]);
    }
  }

  /** Returns the point where the pipe continues. */
  static Point elbow(
      Station s,
      String owner,
      String tag,
      Size size,
      String finish,
      Point corner,
      Point arriving,
      Point next) {
    var leaving = corner.towards(next);
    double extent = size.bend + size.diameter / 2;
    s.part(
        owner,
        tag,
        Stock.generated(
            "DC-ELBOW-" + size.tag + "-" + finish,
            size.tag + " chilled water elbow",
            finish,
            extent,
            size.diameter,
            extent,
            Math.PI * size.diameter * size.wall * Math.PI / 2 * size.bend * 7.85e-6,
            "pipe-elbow",
            Map.of(
                "outerDiameterMm",
                size.diameter,
                "wallThicknessMm",
                size.wall,
                "bendRadiusMm",
                size.bend,
                "angleDegrees",
                90)),
        oriented(corner.plus(arriving, -size.bend), arriving, leaving));
    return corner.plus(leaving, size.bend);
  }

  /** A header along one axis with DN100 branches. Take-offs are distances from the start. */
  static void header(
      Station s,
      String owner,
      String tag,
      String finish,
      Point start,
      Point end,
      Point branch,
      double... takeoffs) {
    var direction = start.towards(end);
    var from = start;
    int index = 0;
    for (double distance : takeoffs) {
      var centre = start.plus(direction, distance);
      index++;
      straight(
          s, owner, tag + "-PIPE-" + index, MAIN, finish, from, centre.plus(direction, -TEE));
      s.part(owner, tag + "-TEE-" + index, tee(finish), oriented(centre, direction, branch));
      from = centre.plus(direction, TEE);
    }
    straight(s, owner, tag + "-PIPE-" + (index + 1), MAIN, finish, from, end);
  }

  private static Stock tee(String finish) {
    double mass = Math.PI * 7.85e-6 * MAIN.wall * (MAIN.diameter * 2 * TEE + BRANCH.diameter * 120);
    return Stock.generated(
        "DC-TEE-DN250-DN100-" + finish,
        "Header take-off DN250 × DN100",
        finish,
        OUTLET + MAIN.diameter / 2,
        MAIN.diameter,
        2 * TEE,
        mass,
        "pipe-tee",
        Map.of(
            "mainOuterDiameterMm",
            MAIN.diameter,
            "branchOuterDiameterMm",
            BRANCH.diameter,
            "wallThicknessMm",
            MAIN.wall,
            "lengthMm",
            2 * TEE,
            "branchLengthMm",
            OUTLET));
  }

  static void cap(Station s, String owner, String tag, String finish, Point at, Point outwards) {
    s.part(
        owner,
        tag,
        DataCentreParts.cover("DC-CAP-" + finish, "Header end cap DN250", finish, MAIN.diameter, 90),
        along(at, outwards));
  }

  /** From a DN100 end to a DN250 pipe, or reversed. */
  static Point reducer(
      Station s, String owner, String tag, String finish, Point at, Point direction, boolean widen) {
    var narrow = widen ? BRANCH : MAIN;
    var wide = widen ? MAIN : BRANCH;
    s.part(
        owner,
        tag,
        Stock.generated(
            "DC-PIPE-REDUCER-" + narrow.tag + "-" + wide.tag + "-" + finish,
            "Reducer " + narrow.tag + " to " + wide.tag,
            finish,
            MAIN.diameter,
            MAIN.diameter,
            REDUCER,
            Math.PI * (MAIN.diameter + BRANCH.diameter) / 2 * 5 * REDUCER * 7.85e-6,
            "pipe-reducer",
            Map.of(
                "inletOuterDiameterMm",
                narrow.diameter,
                "outletOuterDiameterMm",
                wide.diameter,
                "wallThicknessMm",
                5,
                "lengthMm",
                REDUCER)),
        along(at, direction));
    return at.plus(direction, REDUCER);
  }

  /** Support for a DN250 pipe along Z. */
  static Stock saddle(int axisHeight) {
    return Stock.generated(
        "DC-L3-SADDLE-DN250-" + axisHeight,
        "DN250 pipe saddle",
        "FRAME",
        200,
        300,
        axisHeight - MAIN.diameter / 4,
        (300 * 10 + (axisHeight - MAIN.diameter / 2) * 10 + 290 * 10) * 200 * 7.85e-6,
        "pipe-support",
        Map.of(
            "pipeDiameterMm",
            MAIN.diameter,
            "axisHeightMm",
            axisHeight,
            "widthMm",
            300,
            "lengthMm",
            200,
            "plateThicknessMm",
            10));
  }
}
