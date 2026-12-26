package com.laymer.koowayy.bootstrap.station;

/** Coordinates relative to the parent in millimetres and XYZ Euler degrees. */
record Pose(double x, double y, double z, double rx, double ry, double rz) {
  static final Pose ORIGIN = at(0, 0, 0);

  Pose {
    for (double value : new double[] {x, y, z, rx, ry, rz}) {
      if (!Double.isFinite(value)) throw new IllegalArgumentException("Invalid placement");
    }
  }

  static Pose at(double x, double y, double z) {
    return new Pose(x, y, z, 0, 0, 0);
  }
}
