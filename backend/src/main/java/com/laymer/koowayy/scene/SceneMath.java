package com.laymer.koowayy.scene;

import com.laymer.koowayy.catalogue.Definition;

/** World coordinates are metres. Matrix arrays store four columns, as in the scene contract. */
final class SceneMath {
  private SceneMath() {}

  record Point(double x, double y, double z) {}

  record Bounds(Point min, Point max) {
    Bounds union(Bounds other) {
      return new Bounds(
          new Point(
              Math.min(min.x, other.min.x),
              Math.min(min.y, other.min.y),
              Math.min(min.z, other.min.z)),
          new Point(
              Math.max(max.x, other.max.x),
              Math.max(max.y, other.max.y),
              Math.max(max.z, other.max.z)));
    }
  }

  /** XYZ Euler angles in degrees. For column vectors the local matrix is T · Rx · Ry · Rz. */
  static double[] local(double x, double y, double z, double rx, double ry, double rz) {
    double ax = Math.toRadians(rx);
    double ay = Math.toRadians(ry);
    double az = Math.toRadians(rz);
    double cx = Math.cos(ax), sx = Math.sin(ax);
    double cy = Math.cos(ay), sy = Math.sin(ay);
    double cz = Math.cos(az), sz = Math.sin(az);

    return new double[] {
      // Local X axis
      cy * cz,
      cx * sz + sx * sy * cz,
      sx * sz - cx * sy * cz,
      0,
      // Local Y axis
      -cy * sz,
      cx * cz - sx * sy * sz,
      sx * cz + cx * sy * sz,
      0,
      // Local Z axis
      sy,
      -sx * cy,
      cx * cy,
      0,
      // Origin
      x,
      y,
      z,
      1
    };
  }

  static double[] compose(double[] parent, double[] local) {
    double[] world = new double[16];
    for (int col = 0; col < 16; col += 4) {
      for (int row = 0; row < 4; row++) {
        for (int k = 0; k < 4; k++) {
          world[col + row] += parent[4 * k + row] * local[col + k];
        }
      }
    }
    return world;
  }

  /** Transform the local box centre and project its half-extents onto the three world axes. */
  static Bounds worldBounds(double[] world, Definition definition) {
    var dimensions = definition.dimensionsMm();
    double hx = dimensions.length().doubleValue() / 2000;
    double hy = dimensions.height().doubleValue() / 2000;
    double hz = dimensions.width().doubleValue() / 2000;
    double centreY = 0;
    if (definition.geometry() instanceof Definition.GeneratedGeometry generated) {
      centreY =
          switch (generated.generator()) {
            case "flange" -> -hy; // sealing face at the top
            case "washer", "gasket", "hex-nut" -> hy; // bottom face
            case "hex-bolt" -> hy - generated.parameters().get("lengthMm").doubleValue() / 1000;
            default -> 0;
          };
    }

    double x = world[12] + world[4] * centreY;
    double y = world[13] + world[5] * centreY;
    double z = world[14] + world[6] * centreY;
    double dx = Math.abs(world[0]) * hx + Math.abs(world[4]) * hy + Math.abs(world[8]) * hz;
    double dy = Math.abs(world[1]) * hx + Math.abs(world[5]) * hy + Math.abs(world[9]) * hz;
    double dz = Math.abs(world[2]) * hx + Math.abs(world[6]) * hy + Math.abs(world[10]) * hz;
    return new Bounds(new Point(x - dx, y - dy, z - dz), new Point(x + dx, y + dy, z + dz));
  }
}
