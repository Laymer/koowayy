package com.laymer.koowayy.bootstrap.station;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;

/**
 * Installation clearance in mm. Keep a separate cylinder for the head and the shank so a seated
 * fastener can pass through its hole without the larger head penetrating the plate.
 */
final class HardwareClearance {
  private static final double EPS = 1e-6;
  private final List<Pin> pins = new ArrayList<>();
  private final List<Body> bodies = new ArrayList<>();

  void add(Station.Part p, double[] world) {
    Stock item = p.item();
    switch (item.generator()) {
      case "hex-bolt", "socket-screw" -> {
        double length = mm(item, "length");
        pins.add(new Pin(p, world, -length, length, mm(item, "threadDiameter") / 2, true));
        pins.add(new Pin(p, world, 0, mm(item, "headHeight"), item.length() / 2, false));
      }
      case "threaded-rod", "hex-nut", "washer" ->
          pins.add(
              new Pin(
                  p,
                  world,
                  0,
                  item.height(),
                  item.length() / 2,
                  item.generator().equals("threaded-rod")));
      case null, default -> bodies.add(new Body(p, world));
    }
  }

  private static double mm(Stock item, String key) {
    return ((Number) item.parameters().get(key + "Mm")).doubleValue();
  }

  void verify() {
    // An anchor must pass through a drilled baseplate before its tip can enter
    // concrete or a second plate. Foot screws seat directly on their equipment.
    var anchors = new HashSet<Pin>();
    for (var body : bodies) {
      if (!"baseplate".equals(body.part.item().generator())) continue;
      for (var pin : pins) {
        if (pin.shaft && body.near(pin) && body.local(pin).throughHole()) anchors.add(pin);
      }
    }
    for (var body : bodies) {
      for (var pin : pins) {
        if (body.near(pin) && body.local(pin).intersects(anchors)) {
          throw new IllegalArgumentException(
              "Hardware clearance " + pin.part.code() + " and " + body.part.code());
        }
      }
    }
  }

  private record Pin(
      Station.Part part,
      double[] world,
      double start,
      double length,
      double radius,
      boolean shaft) {}

  /**
   * Project the hardware axis into the obstacle's local frame using the transpose of its world
   * rotation. Include the radial projection in each interval and allow tangency.
   */
  private record Span(double centre, double half) {
    double low() {
      return centre - half;
    }

    double high() {
      return centre + half;
    }

    boolean overlaps(double from, double to) {
      return high() > from + EPS && low() < to - EPS;
    }

    double nearest(double coordinate) {
      return Math.max(0, Math.abs(centre - coordinate) - half);
    }

    double farthest(double coordinate) {
      return Math.abs(centre - coordinate) + half;
    }

    static Span project(double[] body, int axis, Pin pin) {
      var w = pin.world;
      double origin = 0, direction = 0;
      for (int i = 0; i < 3; i++) {
        origin += (w[12 + i] - body[12 + i]) * body[axis + i];
        direction += w[4 + i] * body[axis + i];
      }
      double half = pin.length / 2;
      return new Span(
          origin + direction * (pin.start + half),
          half * Math.abs(direction)
              + pin.radius * Math.sqrt(Math.max(0, 1 - direction * direction)));
    }
  }

  private record Body(Station.Part part, double[] world) {
    boolean near(Pin pin) {
      var item = part.item();
      double radius = pin.radius + Math.max(Math.abs(pin.start), Math.abs(pin.start + pin.length));
      // Generator origins lie on or inside their declared extent. Broad phase only.
      for (int i = 0; i < 3; i++) {
        double extent =
            Math.abs(world[i]) * item.length()
                + Math.abs(world[i + 4]) * item.height()
                + Math.abs(world[i + 8]) * item.width();
        if (Math.abs(world[i + 12] - pin.world[i + 12]) > extent + radius) return false;
      }
      return true;
    }

    Local local(Pin pin) {
      var x = Span.project(world, 0, pin);
      var y = Span.project(world, 4, pin);
      var z = Span.project(world, 8, pin);
      return new Local(part.item(), pin, x, y, z);
    }
  }

  private record Local(Stock item, Pin pin, Span x, Span y, Span z) {
    double size(String key) {
      return mm(item, key);
    }

    boolean box(double x0, double x1, double y0, double y1, double z0, double z1) {
      return x.overlaps(x0, x1) && y.overlaps(y0, y1) && z.overlaps(z0, z1);
    }

    boolean vertical() {
      return x.half <= pin.radius + EPS && z.half <= pin.radius + EPS;
    }

    boolean screw() {
      return pin.shaft && pin.part.item().generator().equals("socket-screw");
    }

    boolean cylinder(
        Span axis, double from, double to, Span a, double u, Span b, double v, double radius) {
      if (!axis.overlaps(from, to)) return false;
      if (a.half <= pin.radius + EPS && b.half <= pin.radius + EPS)
        return Math.hypot(a.centre - u, b.centre - v) < radius + pin.radius - EPS;
      return Math.hypot(a.nearest(u), b.nearest(v)) < radius - EPS;
    }

    boolean upright(double from, double to, double radius) {
      return cylinder(y, from, to, x, 0, z, 0, radius);
    }

    boolean axial(double from, double to, double height, double radius) {
      return cylinder(x, from, to, y, height, z, 0, radius);
    }

    boolean intersects(HashSet<Pin> anchors) {
      double l = item.length(), h = item.height(), w = item.width();
      // DN100 castings share the validated 180 mm PCD / 18 mm holes.
      // The renderer puts the neck halfway between the bore and the hole's inside edge.
      return switch (item.generator()) {
        case null -> upright(0, h, l / 2);
        case "straight-pipe", "round-cover", "handwheel" -> upright(0, h, l / 2);
        case "pipe-tee" ->
            upright(-h / 2, h / 2, size("mainOuterDiameter") / 2)
                || axial(0, size("branchLength"), 0, size("branchOuterDiameter") / 2);
        case "pipe-elbow" -> elbow();
        case "shell-course" -> shellCourse();
        case "pipe-reducer" -> {
          double t =
              Math.clamp(
                  (size("inletOuterDiameter") < size("outletOuterDiameter") ? y.high() : y.low())
                      / h,
                  0,
                  1);
          yield upright(
              0, h, (size("inletOuterDiameter") * (1 - t) + size("outletOuterDiameter") * t) / 2);
        }
        case "pressure-vessel" -> {
          double depth = size("headDepth");
          double cap = Math.max(0, Math.max(depth - y.high(), y.low() - h + depth)) / depth;
          yield upright(0, h, l / 2 * Math.sqrt(Math.max(0, 1 - cap * cap)));
        }
        case "pump-casing" -> {
          double half = size("casingWidth") / 2, axis = size("axisHeight");
          // Tapped casing screws start exactly on the axial cover face.
          boolean tapped =
              screw()
                  && Math.abs(x.high() - half) < EPS
                  && Math.abs(Math.hypot(y.centre - axis, z.centre) - 51) < EPS;
          double reach = size("suctionReach"),
              outlet = size("dischargeHeight"),
              t = size("flangeThickness");
          yield !tapped && axial(-half, half, axis, size("casingDiameter") / 2)
              || axial(-reach, -half, axis, (size("suctionBoreDiameter") / 2 + 81) / 2)
              || upright(
                  axis + size("casingDiameter") / 2,
                  outlet,
                  (size("dischargeBoreDiameter") / 2 + 81) / 2)
              || axial(-reach, -reach + t, axis, size("suctionFlangeDiameter") / 2)
                  && !fitsCastHole(y, axis)
              || upright(outlet - t, outlet, size("dischargeFlangeDiameter") / 2)
                  && !fitsCastHole(x, 0);
        }
        case "electric-motor" ->
            axial(0, size("length"), size("axisHeight"), size("frameDiameter") / 2)
                || axial(-size("shaftLength"), 0, size("axisHeight"), size("shaftDiameter") / 2)
                || motorFeet();
        case "ball-valve-body" -> {
          double t = size("flangeThickness"), span = h - 2 * t;
          double neck = (size("boreDiameter") / 2 + 81) / 2;
          double offset = Math.max(0, y.nearest(h / 2) - 0.08 * span) / (0.3 * span);
          double shell =
              neck
                  + (size("bodyDiameter") / 2 - neck) * Math.sqrt(Math.max(0, 1 - offset * offset));
          yield upright(0, h, shell)
              || (upright(0, t, size("flangeDiameter") / 2)
                      || upright(h - t, h, size("flangeDiameter") / 2))
                  && !fitsCastHole(x, 0)
              || stemAndGland(neck, span);
        }
        case "pressure-relief-valve" -> {
          double neck = (size("nominalDiameter") / 2 + 81) / 2;
          double t = size("flangeThickness"),
              reach = size("outletReach"),
              outlet = size("outletHeight");
          double chamber = outlet - neck;
          double shoulder = 0.7 * (chamber - t);
          // Maximum radius of the lower quarter-ellipse within the hardware's Y interval.
          double offset = Math.clamp((chamber - y.high()) / shoulder, 0, 1);
          double flare =
              neck + (size("housingDiameter") / 2 - neck) * Math.sqrt(1 - offset * offset);
          yield upright(0, h, neck)
              || upright(t, chamber, flare)
              || upright(chamber, h * 0.65, size("housingDiameter") / 2)
              || axial(0, reach, outlet, neck)
              || upright(0, t, size("flangeDiameter") / 2) && !fitsCastHole(x, 0)
              || axial(reach - t, reach, outlet, size("flangeDiameter") / 2)
                  && !fitsCastHole(y, outlet);
        }
        case "flange", "blind-flange" -> upright(-h, 0, l / 2) && !fitsBoltHole();
        case "gasket" ->
            upright(0, h, l / 2)
                && Math.hypot(x.farthest(0), z.farthest(0)) > size("innerDiameter") / 2;
        case "exchanger-frame", "exchanger-plate" -> box(0, l, 0, h, -w / 2, w / 2) && !fitsTie();
        case "steel-beam" -> section(x, y, z, l, h, w, (String) item.parameters().get("section"));
        case "steel-column" -> section(y, x, z, h, l, w, "I");
        case "railing-segment" -> axial(0, l, 0, w / 2);
        case "pipe-support" -> saddle();
        case "stair-tread", "support-bracket" -> box(0, l, -h, 0, -w / 2, w / 2);
        case "rack-frame" -> rackFrame();
        case "server-chassis" -> {
          double body = size("bodyWidth") / 2;
          yield box(-size("bezelDepth"), size("depth"), 0, h, -body, body)
              || box(-size("earThickness"), 0, 0, h, -w / 2, w / 2) && !fitsEarSlot();
        }
        // The space above the rungs is free for cables and their fixings.
        case "cable-tray" ->
            box(0, l, 0, h, -w / 2, w / 2)
                && (y.low() < size("rungHeight") - EPS
                    || z.farthest(0) > w / 2 - size("thickness") + EPS);
        case "fan-rotor" ->
            upright(0, h, l / 2)
                && !(vertical()
                    && Math.hypot(x.centre, z.centre) + pin.radius
                        <= size("boreDiameter") / 2 + EPS);
        case "baseplate" ->
            box(-l / 2, l / 2, 0, h, -w / 2, w / 2)
                && !throughHole()
                && !((screw() || anchors.contains(pin))
                    && vertical()
                    && y.low() > 0
                    && y.high() > h);
        case "concrete-slab" ->
            box(-l / 2, l / 2, 0, h, -w / 2, w / 2)
                && !(vertical() && anchors.contains(pin) && y.low() > 0 && y.high() > h);
        default -> box(-l / 2, l / 2, 0, h, -w / 2, w / 2);
      };
    }

    /**
     * Bound the mirrored feet across all three core tessellations used by equipment-machines.ts.
     */
    boolean motorFeet() {
      double length = size("footLength"),
          edge = size("footWidth") / 2,
          thickness = size("footThickness");
      double from = (size("length") - length) / 2, to = from + length;
      if (!x.overlaps(from, to)) return false;
      double core = size("frameDiameter") / 2 - size("finHeight");
      for (int segments : new int[] {16, 32, 48}) {
        double surface = core * Math.cos(Math.PI / segments);
        double outer = Math.min(0.8 * surface, 0.9 * edge), inner = 0.6 * outer;
        double top = size("axisHeight") - 0.9 * Math.sqrt(surface * surface - outer * outer);
        boolean seated = screw() && vertical() && Math.abs(y.high() - thickness) < EPS;
        if (!seated
            && y.overlaps(0, thickness)
            && z.nearest(0) < edge - EPS
            && z.farthest(0) > 0.8 * inner + EPS) return true;
        double inset = 0.05 * length;
        if (top > thickness
            && x.overlaps(from + inset, to - inset)
            && y.overlaps(thickness / 2, top)
            && z.nearest(0) < outer - EPS
            && z.farthest(0) > inner + EPS) return true;
      }
      return false;
    }

    /** The spindle narrows beyond the gland, as in equipment-valves.ts. */
    boolean stemAndGland(double neck, double span) {
      double bore = size("boreDiameter") / 2, body = size("bodyDiameter") / 2;
      double inner = bore + 0.3 * (neck - bore);
      double start = inner + 0.3 * (body - inner);
      double widest =
          Math.min(0.3 * span, Math.sqrt(Math.max(0, 0.97 * body * 0.97 * body - start * start)));
      double stem = size("stemDiameter") / 2, gland = Math.min(1.6 * stem, (stem + widest) / 2);
      double end = body + 0.35 * (size("stemHeight") - body);
      return axial(start, end, item.height() / 2, gland)
          || axial(end, size("stemHeight"), item.height() / 2, stem);
    }

    /**
     * In the XY plane the 90-degree sweep is the upper left quadrant about (R,0). Find the range of
     * radii subtended by the projected fastener and the distance from that range to the pipe
     * centreline.
     */
    boolean elbow() {
      double r = size("bendRadius");
      if (x.low() >= r - EPS || y.high() <= EPS) return false;
      double inner = Math.hypot(x.nearest(r), y.nearest(0));
      double outer = Math.hypot(r - x.low(), y.high());
      double gap = Math.max(0, Math.max(inner - r, r - outer));
      return Math.hypot(gap, z.nearest(0)) < size("outerDiameter") / 2 - EPS;
    }

    /** A tapered course is hollow. Only its wall within the pin's height can obstruct hardware. */
    boolean shellCourse() {
      if (((Number) item.parameters().get("sweepDegrees")).intValue() == 180 && z.low() >= -EPS)
        return false;
      double height = size("height");
      double r = size("bottomDiameter") / 2;
      double slope = (size("topDiameter") / 2 - r) / height;
      double low = r + slope * Math.clamp(y.low(), 0, height);
      double high = r + slope * Math.clamp(y.high(), 0, height);
      double bore = Math.min(low, high) - size("wallThickness");
      return upright(0, height, Math.max(low, high))
          && Math.hypot(x.farthest(0), z.farthest(0)) > bore + EPS;
    }

    boolean fitsCastHole(Span transverse, double offset) {
      if (transverse.half > pin.radius + EPS || z.half > pin.radius + EPS) return false;
      return onPattern(transverse.centre - offset, 8, 90, 9);
    }

    boolean fitsBoltHole() {
      if (!vertical()) return false;
      int count = ((Number) item.parameters().get("boltHoleCount")).intValue();
      double r = size("boltCircleDiameter") / 2;
      return onPattern(x.centre, count, r, size("boltHoleDiameter") / 2);
    }

    boolean onPattern(double u, int count, double r, double hole) {
      for (int i = 0; i < count; i++) {
        double angle = 2 * Math.PI * i / count;
        if (Math.hypot(u - r * Math.cos(angle), z.centre - r * Math.sin(angle)) + pin.radius
            <= hole + EPS) return true;
      }
      return false;
    }

    boolean fitsTie() {
      if (!item.generator().equals("exchanger-frame") || !pin.shaft) return false;
      double diameter = size("rodHoleDiameter");
      int rows = ((Number) item.parameters().get("rodHoleCount")).intValue();
      double pitch = item.height() / rows;
      double dz = Math.abs(z.centre) - (item.width() / 2 - diameter);
      double dy = y.centre - (Math.floor(y.centre / pitch) + 0.5) * pitch;
      return y.half <= pin.radius + EPS
          && z.half <= pin.radius + EPS
          && Math.hypot(dy, dz) + pin.radius <= diameter / 2 + EPS;
    }

    boolean throughHole() {
      if (!vertical() || !pin.shaft) return false;
      double dx = Math.abs(x.centre) - size("holeSpacingX") / 2;
      double dz = Math.abs(z.centre) - size("holeSpacingZ") / 2;
      return y.low() <= EPS
          && y.high() >= item.height() - EPS
          && Math.hypot(dx, dz) + pin.radius <= size("holeDiameter") / 2 + EPS;
    }

    boolean section(
        Span along,
        Span depth,
        Span side,
        double length,
        double height,
        double width,
        String type) {
      if (!along.overlaps(0, length)
          || !depth.overlaps(-height / 2, height / 2)
          || !side.overlaps(-width / 2, width / 2)) return false;
      double flange = height / 2 - size("flangeThickness"), web = size("webThickness");
      if (depth.low() < -flange - EPS || (!type.equals("L") && depth.high() > flange + EPS))
        return true;
      return switch (type) {
        case "BOX" -> side.farthest(0) > width / 2 - web + EPS;
        case "U", "L" -> side.low() < -width / 2 + web - EPS;
        default -> side.nearest(0) < web / 2 - EPS;
      };
    }

    boolean alongX() {
      return y.half <= pin.radius + EPS && z.half <= pin.radius + EPS;
    }

    /** The slots of a rack-mounted unit are open towards the outer edges of its ears. */
    boolean fitsEarSlot() {
      double slot = size("slotHeight") / 2;
      return alongX()
          && y.farthest(size("slotOffset")) <= slot + EPS
          && Math.abs(z.centre) - pin.radius >= size("slotSpacing") / 2 - slot - EPS;
    }

    /** Base, roof, posts, braces and mounting rails. Everything between them is open. */
    boolean rackFrame() {
      double height = item.height(), post = size("postWidth"), rail = size("railWidth") / 2;
      double front = item.length() / 2, side = item.width() / 2;
      if (!box(-front, front, 0, height, -side, side)) return false;
      if (y.low() < post - EPS || y.high() > height - post + EPS) return true;
      if (x.farthest(0) > front - post + EPS && z.farthest(0) > side - post + EPS) return true;
      if (z.farthest(0) > side - post / 2 + EPS
          && Math.min(y.nearest(height / 3), y.nearest(2 * height / 3)) < post / 2 - EPS)
        return true;
      double middle = front - size("railInset") - rail, line = size("railSpacing") / 2;
      return Math.min(x.nearest(middle), x.nearest(-middle)) < rail - EPS
          && Math.min(z.nearest(line), z.nearest(-line)) < rail - EPS
          && !fitsRailHole(rail, line);
    }

    /** Square holes, 0.6 rail widths wide, at the centre of each unit. */
    boolean fitsRailHole(double rail, double line) {
      double pitch = 44.45, hole = 0.6 * rail;
      int count = ((Number) item.parameters().get("unitCount")).intValue();
      double unit = (y.centre - (item.height() - count * pitch) / 2) / pitch;
      return alongX()
          && unit > 0
          && unit < count
          && Math.abs(unit - Math.floor(unit) - 0.5) * pitch + pin.radius <= hole + EPS
          && Math.abs(Math.abs(z.centre) - line) + pin.radius <= hole + EPS;
    }

    boolean saddle() {
      double t = size("plateThickness"), axis = size("axisHeight"), r = size("pipeDiameter") / 2;
      if (!x.overlaps(-item.length() / 2, item.length() / 2)) return false;
      boolean tapped = screw() && vertical() && Math.abs(y.high() - t) < EPS;
      return !tapped && y.overlaps(0, t) && z.overlaps(-item.width() / 2, item.width() / 2)
          || y.overlaps(t, axis - r) && z.overlaps(-t / 2, t / 2)
          || y.low() < axis - r / 2
              && Math.hypot(y.nearest(axis), z.nearest(0)) < r + t - EPS
              && Math.hypot(y.farthest(axis), z.farthest(0)) > r + EPS;
    }
  }
}
