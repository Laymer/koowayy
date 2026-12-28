package com.laymer.koowayy.scene;

import com.laymer.koowayy.catalogue.Definition;
import tools.jackson.databind.JsonNode;

/** World coordinates are metres. Matrix arrays store four columns, as in the scene contract. */
public final class SceneMath {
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
  public static double[] local(double x, double y, double z, double rx, double ry, double rz) {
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

  public static double[] compose(double[] parent, double[] local) {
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
    Point c = localCentre(definition.geometry(), hx, hy, hz);
    double x = world[12] + world[0] * c.x + world[4] * c.y + world[8] * c.z;
    double y = world[13] + world[1] * c.x + world[5] * c.y + world[9] * c.z;
    double z = world[14] + world[2] * c.x + world[6] * c.y + world[10] * c.z;
    double dx = Math.abs(world[0]) * hx + Math.abs(world[4]) * hy + Math.abs(world[8]) * hz;
    double dy = Math.abs(world[1]) * hx + Math.abs(world[5]) * hy + Math.abs(world[9]) * hz;
    double dz = Math.abs(world[2]) * hx + Math.abs(world[6]) * hy + Math.abs(world[10]) * hz;
    return new Bounds(new Point(x - dx, y - dy, z - dz), new Point(x + dx, y + dy, z + dz));
  }

  /** Locate the box relative to the generator's attachment origin, per contracts/geometry. */
  private static Point localCentre(Definition.Geometry geometry, double hx, double hy, double hz) {
    // Approved impeller models are normalised at the centre of the hub underside.
    if (geometry instanceof Definition.ModelGeometry) return new Point(0, hy, 0);
    var generated = (Definition.GeneratedGeometry) geometry;
    var p = generated.parameters();
    String key = generated.generator() + "-v" + generated.version();
    return switch (key) {
      case "flange-v1", "flange-v2", "blind-flange-v1" -> new Point(0, -hy, 0);
      case "hex-bolt-v1", "socket-screw-v1" -> new Point(0, hy - metres(p, "lengthMm"), 0);
      case "steel-beam-v1", "railing-segment-v1" -> new Point(hx, 0, 0);
      case "support-bracket-v1", "stair-tread-v1" -> new Point(hx, -hy, 0);
      case "exchanger-plate-v1", "exchanger-frame-v1", "cable-tray-v1" -> new Point(hx, hy, 0);
      case "server-chassis-v1" -> new Point(hx - metres(p, "bezelDepthMm"), hy, 0);
      case "pipe-clamp-v1" -> new Point(0, 0, hz);
      case "shell-course-v1" -> new Point(0, hy, p.get("sweepDegrees").intValue() == 180 ? -hz : 0);
      case "pipe-elbow-v1" -> new Point(hx - metres(p, "outerDiameterMm") / 2, hy, 0);
      case "pipe-tee-v1" -> new Point(hx - metres(p, "mainOuterDiameterMm") / 2, 0, 0);
      case "handwheel-v1" -> new Point(0, metres(p, "hubHeightMm") / 2, 0);
      case "electric-motor-v1" -> new Point(hx - metres(p, "shaftLengthMm"), hy, 0);
      case "ball-valve-body-v1", "pressure-relief-valve-v1" -> {
        String body = key.equals("ball-valve-body-v1") ? "bodyDiameterMm" : "housingDiameterMm";
        double radius = Math.max(metres(p, body), metres(p, "flangeDiameterMm")) / 2;
        yield new Point(hx - radius, hy, 0);
      }
      case "pump-casing-v1" -> {
        // Either the suction face or the discharge flange sets the negative X limit.
        double reach =
            Math.max(metres(p, "suctionReachMm"), metres(p, "dischargeFlangeDiameterMm") / 2);
        double radius =
            Math.max(metres(p, "casingDiameterMm"), metres(p, "suctionFlangeDiameterMm")) / 2;
        yield new Point(hx - reach, metres(p, "axisHeightMm") - radius + hy, 0);
      }
      case "washer-v1",
          "gasket-v1",
          "hex-nut-v1",
          "threaded-rod-v1",
          "straight-pipe-v1",
          "pipe-reducer-v1",
          "pipe-support-v1",
          "steel-column-v1",
          "baseplate-v1",
          "concrete-slab-v1",
          "round-cover-v1",
          "box-enclosure-v1",
          "pressure-vessel-v1",
          "pressure-gauge-v1",
          "rack-frame-v1",
          "fan-rotor-v1" ->
          new Point(0, hy, 0);
      default -> throw new IllegalArgumentException("Unknown geometry origin for " + key);
    };
  }

  private static double metres(JsonNode parameters, String name) {
    return parameters.get(name).doubleValue() / 1000;
  }
}
