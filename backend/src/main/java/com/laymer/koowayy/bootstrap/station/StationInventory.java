package com.laymer.koowayy.bootstrap.station;

import com.laymer.koowayy.geometry.DefinitionValidator;
import com.laymer.koowayy.scene.SceneMath;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** Validate a complete station before persisting it. Positions are in millimetres. */
record StationInventory(
    int instances, int definitions, int assemblies, Map<String, Integer> bySystem, String sha256) {
  private static final JsonMapper JSON =
      JsonMapper.builder().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build();
  private static final Set<String> SYSTEMS =
      Set.of(
          Layout.PRIMARY,
          Layout.SECONDARY,
          Layout.TRANSFER,
          Layout.PRESSURE,
          Layout.STRUCTURE,
          Layout.MAINTENANCE,
          Layout.INSTRUMENTS);

  static StationInventory inspect(Station station) {
    var digest = sha256Digest();
    var stock = new TreeMap<String, Stock>();
    for (var item : station.definitions()) {
      require(stock.put(item.code(), item) == null, "Duplicate definition " + item.code());
      if (item.modelId() == null) {
        DefinitionValidator.validateParameters(
            item.generator(), item.version(), JSON.valueToTree(item.parameters()));
      } else {
        require(
            Equipment.impeller().modelId().equals(item.modelId()),
            "Unknown station model " + item.code());
      }
      probability(Ratings.of(item).percent(), item.code());
    }
    var hierarchy = station.assemblies();
    var parts = station.parts();
    var codes = new HashSet<String>();
    var systems = new HashMap<String, String>();
    var counts = new TreeMap<String, Integer>();
    var worlds = new HashMap<String, double[]>();
    var connections = new Connections();
    var entities = new TreeMap<String, Object>();
    for (var a : hierarchy) {
      require(codes.add(a.code()), "Duplicate identifier " + a.code());
      boolean root = a.parent() == null;
      require(
          root == a.type().equals("SYSTEM")
              && (root ? SYSTEMS.contains(a.code()) : systems.containsKey(a.parent())),
          "Unreachable assembly " + a.code());
      systems.put(a.code(), root ? a.code() : systems.get(a.parent()));
      double[] world = transform(worlds.get(a.parent()), a.pose());
      worlds.put(a.code(), world);
      entities.put(a.code(), List.of(a.uuid(), a));
      if (a.type().equals("JOINT")) connections.joints.put(a.code(), world);
    }
    var used = new HashSet<String>();
    for (var p : parts) {
      require(codes.add(p.code()), "Duplicate identifier " + p.code());
      var system = systems.get(p.parent());
      require(system != null, "Orphan component " + p.code());
      counts.merge(system, 1, Integer::sum);
      require(
          p.item().equals(stock.get(p.item().code())),
          "Missing or inconsistent definition " + p.code());
      used.add(p.item().code());
      var override = Ratings.override(p);
      if (override != null) probability(override, p.code());
      entities.put(
          p.code(),
          List.of(
              p.uuid(),
              p.parent(),
              p.item().code(),
              p.pose(),
              override == null ? "inherit" : override));
      connections.add(p, transform(worlds.get(p.parent()), p.pose()), system);
    }

    require(used.equals(stock.keySet()), "Unused definitions");
    require(counts.keySet().equals(SYSTEMS), "Missing or empty system " + counts.keySet());
    require(
        parts.size() >= 10000 && parts.size() <= 25000, "Invalid instance count " + parts.size());
    connections.verify();
    // Sort keys recursively, including geometry maps. Keep poses local and hash definitions once.
    digest.update(JSON.writeValueAsBytes(stock));
    for (var item : stock.values()) digest.update(JSON.writeValueAsBytes(Ratings.of(item)));
    digest.update(JSON.writeValueAsBytes(entities));
    return new StationInventory(
        parts.size(),
        stock.size(),
        hierarchy.size(),
        Collections.unmodifiableMap(counts),
        HexFormat.of().formatHex(digest.digest()));
  }

  private static MessageDigest sha256Digest() {
    try {
      return MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException(ex);
    }
  }

  private static void probability(BigDecimal value, String code) {
    require(
        value.signum() >= 0 && value.compareTo(BigDecimal.valueOf(100)) <= 0,
        "Invalid probability " + code);
  }

  private static void require(boolean valid, String message) {
    if (!valid) throw new IllegalArgumentException(message);
  }

  private static double[] transform(double[] parent, Pose pose) {
    double[] local = SceneMath.local(pose.x(), pose.y(), pose.z(), pose.rx(), pose.ry(), pose.rz());
    var world = parent == null ? local : SceneMath.compose(parent, local);
    for (double value : world) require(Double.isFinite(value), "Invalid transform " + pose);
    return world;
  }

  /**
   * Match exact nominal attachment points to the nearest micron, independent of Euler
   * decomposition.
   */
  private record Point(long x, long y, long z) {
    static Point at(double x, double y, double z) {
      return new Point(Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000));
    }

    static Point local(double[] w, double x, double y, double z) {
      return at(
          w[12] + x * w[0] + y * w[4] + z * w[8],
          w[13] + x * w[1] + y * w[5] + z * w[9],
          w[14] + x * w[2] + y * w[6] + z * w[10]);
    }

    static Point normal(double[] w, int axis) {
      int index = (Math.abs(axis) - 1) * 4;
      int sign = Integer.signum(axis);
      return at(sign * w[index], sign * w[index + 1], sign * w[index + 2]);
    }

    Point opposite() {
      return new Point(-x, -y, -z);
    }
  }

  private record End(String code, Point normal) {}

  private record Face(String code, Point normal, double thickness, Set<Point> holes) {}

  private static double parameter(Stock stock, String name) {
    return ((Number) stock.parameters().get(name)).doubleValue();
  }

  /**
   * Conservative clearance envelopes for straight DN100 process pipes and fasteners. Their axes
   * follow the hall grid. Measure separation between the two finite centre lines before expanding
   * each by its maximum radius, including bolt heads.
   */
  private record Envelope(
      String code, double x, double y, double z, double hx, double hy, double hz, double radius) {
    static Envelope of(Station.Part p, double[] w, double start, double length, double diameter) {
      double centre = start + length / 2;
      return new Envelope(
          p.code(),
          w[12] + w[4] * centre,
          w[13] + w[5] * centre,
          w[14] + w[6] * centre,
          Math.abs(w[4]) * length / 2,
          Math.abs(w[5]) * length / 2,
          Math.abs(w[6]) * length / 2,
          diameter / 2);
    }

    boolean intersects(Envelope other) {
      double dx = Math.max(0, Math.abs(x - other.x) - hx - other.hx);
      double dy = Math.max(0, Math.abs(y - other.y) - hy - other.hy);
      double dz = Math.max(0, Math.abs(z - other.z) - hz - other.hz);
      double clearance = radius + other.radius;
      return dx * dx + dy * dy + dz * dz < clearance * clearance;
    }
  }

  /** DN100 connections use the attachment origins and axes from contracts/geometry. */
  private static final class Connections {
    final List<Envelope> spools = new ArrayList<>();
    final List<Envelope> fasteners = new ArrayList<>();
    final Map<String, double[]> joints = new LinkedHashMap<>();
    final Map<String, Station.Part> hardware = new HashMap<>();
    final Map<Point, Face> faces = new LinkedHashMap<>();
    final Map<Point, List<End>> ends = new LinkedHashMap<>();

    void end(String code, double[] w, double x, double y, double z, int axis) {
      ends.computeIfAbsent(Point.local(w, x, y, z), k -> new ArrayList<>())
          .add(new End(code, Point.normal(w, axis)));
    }

    void face(Station.Part p, double[] w, double x, double y, int axis, String prefix) {
      var item = p.item();
      String bolt = prefix.isEmpty() ? "bolt" : prefix + "Bolt";
      String count = bolt + (prefix.equals("flange") ? "Count" : "HoleCount");
      require(
          parameter(item, count) == 8
              && parameter(item, bolt + "CircleDiameterMm") == 180
              && parameter(item, bolt + "HoleDiameterMm") == 18,
          "Invalid bolt pattern " + p.code());
      var holes = new HashSet<Point>();
      for (int i = 0; i < 8; i++) {
        double u = 90 * Math.cos(i * Math.PI / 4), v = 90 * Math.sin(i * Math.PI / 4);
        holes.add(
            Point.local(
                w, x + (Math.abs(axis) == 1 ? 0 : u), y + (Math.abs(axis) == 1 ? u : 0), v));
      }
      double thickness =
          parameter(
              item, item.generator().contains("flange") ? "thicknessMm" : "flangeThicknessMm");
      var face = new Face(p.code(), Point.normal(w, axis), thickness, holes);
      require(
          faces.put(Point.local(w, x, y, 0), face) == null, "Overlapping flange faces " + p.code());
    }

    void add(Station.Part p, double[] w, String system) {
      var item = p.item();
      String code = p.code();
      if (joints.containsKey(p.parent())) {
        // Preserve the vertical slice's zero-padded engineering identifiers.
        String key =
            p.parent().equals("J-101")
                ? code.replace("-G01", "-G").replaceFirst("0([1-8])$", "$1")
                : code;
        require(hardware.put(key, p) == null, "Duplicate connection hardware " + code);
      }
      if (item.modelId() != null) return;
      if (system.equals(Layout.MAINTENANCE)
          && item.generator().equals("flange")
          && !joints.containsKey(p.parent())) return;
      switch (item.generator()) {
        case "hex-bolt", "socket-screw" ->
            fasteners.add(
                Envelope.of(p, w, -parameter(item, "lengthMm"), item.height(), item.length()));
        case "threaded-rod", "hex-nut", "washer" ->
            fasteners.add(Envelope.of(p, w, 0, item.height(), item.length()));
        case "flange", "blind-flange" -> {
          face(p, w, 0, 0, 2, "");
          if (item.generator().equals("flange") && !system.equals(Layout.MAINTENANCE))
            end(code, w, 0, -parameter(item, "thicknessMm"), 0, -2);
        }
        case "pump-casing" -> {
          face(
              p,
              w,
              -parameter(item, "suctionReachMm"),
              parameter(item, "axisHeightMm"),
              -1,
              "suction");
          face(p, w, 0, parameter(item, "dischargeHeightMm"), 2, "discharge");
        }
        case "ball-valve-body" -> {
          face(p, w, 0, 0, -2, "");
          face(p, w, 0, parameter(item, "lengthMm"), 2, "");
        }
        case "pressure-relief-valve" -> {
          face(p, w, 0, 0, -2, "flange");
          face(
              p,
              w,
              parameter(item, "outletReachMm"),
              parameter(item, "outletHeightMm"),
              1,
              "flange");
        }
        case "straight-pipe", "pipe-reducer" -> {
          if (item.code().startsWith("PW-DN100-"))
            spools.add(
                Envelope.of(
                    p, w, 0, parameter(item, "lengthMm"), parameter(item, "outerDiameterMm")));
          if (item.code().startsWith("PW-DN100-") || item.code().startsWith("PM-CHECK-")) {
            end(code, w, 0, 0, 0, -2);
            end(code, w, 0, parameter(item, "lengthMm"), 0, 2);
            if (item.code().equals("PM-CHECK-BODY")) end(code, w, 70, 80, 0, 1);
          }
        }
        case "pipe-elbow" -> {
          double r = parameter(item, "bendRadiusMm");
          require(parameter(item, "angleDegrees") == 90, "Unexpected bend " + code);
          end(code, w, 0, 0, 0, -2);
          end(code, w, r, r, 0, 1);
        }
        case "pipe-tee" -> {
          double half = parameter(item, "lengthMm") / 2;
          end(code, w, 0, -half, 0, -2);
          end(code, w, 0, half, 0, 2);
          end(code, w, parameter(item, "branchLengthMm"), 0, 0, 1);
        }
        case "pressure-vessel" -> end(code, w, 0, 0, 0, -2);
        case "exchanger-frame" -> {
          boolean fixed = code.endsWith("-FIXED");
          for (int row : new int[] {-1, 1})
            for (int column : new int[] {-1, 1}) {
              end(
                  code,
                  w,
                  fixed ? 0 : parameter(item, "thicknessMm"),
                  (parameter(item, "heightMm") + row * parameter(item, "portSpacingYMm")) / 2,
                  column * parameter(item, "portSpacingZMm") / 2,
                  fixed ? -1 : 1);
            }
        }
        default -> {}
      }
    }

    void verify() {
      for (var spool : spools)
        for (var fastener : fasteners) {
          if (spool.intersects(fastener))
            throw new IllegalArgumentException(
                "Hardware clearance " + fastener.code() + " and " + spool.code());
        }
      joints.forEach(this::joint);
      for (int side : new int[] {-1, 1})
        for (int z : new int[] {-9570, -9130}) {
          var terminal = faces.remove(Point.at(side * 18000, 4200, z));
          require(
              terminal != null && terminal.normal().equals(Point.at(side, 0, 0)),
              "Misaligned utility terminal " + z);
        }
      if (!faces.isEmpty())
        throw new IllegalArgumentException(
            "Unmatched flange " + faces.values().iterator().next().code());
      if (!hardware.isEmpty())
        throw new IllegalArgumentException(
            "Unexpected joint hardware " + hardware.keySet().iterator().next());
      // External connections and free discharge points are deliberately unpaired in the hall.
      for (int z : new int[] {Layout.PRIMARY_SUPPLY_Z, Layout.SECONDARY_SUPPLY_Z})
        boundary(-16000, 2000, z, -1);
      for (int z : new int[] {Layout.PRIMARY_RETURN_Z, Layout.SECONDARY_RETURN_Z})
        boundary(-16000, 440, z, -1);
      boundary(15300, 100, 4350, -2);
      boundary(12700, 100, 6550, -2);
      boundary(16300, 0, 8600, -2);
      ends.forEach((point, pair) ->
          require(
              pair.size() == 2
                  && pair.getFirst().normal().equals(pair.getLast().normal().opposite()),
              "Unmatched pipe connection " + point + " " + pair));
    }

    void boundary(int x, int y, int z, int axis) {
      var point = Point.at(x, y, z);
      var pair = ends.remove(point);
      require(
          pair != null
              && pair.size() == 1
              && pair.getFirst()
                  .normal()
                  .equals(axis == -1 ? Point.at(-1, 0, 0) : Point.at(0, -1, 0)),
          "Missing boundary connection " + point);
    }

    Station.Part seated(String code, String generator, double x, double y, double z) {
      var p = hardware.remove(code);
      require(
          p != null && generator.equals(p.item().generator()), "Missing " + generator + " " + code);
      Pose pose = p.pose();
      require(
          Point.at(x, y, z).equals(Point.at(pose.x(), pose.y(), pose.z()))
              && pose.rx() == 0
              && pose.rz() == 0,
          "Misaligned " + code);
      return p;
    }

    void joint(String code, double[] w) {
      var seal = seated(code + "-G", "gasket", 0, 0, 0).item();
      double gap = parameter(seal, "thicknessMm");
      var first = faces.remove(Point.local(w, 0, 0, 0));
      var second = faces.remove(Point.local(w, 0, gap, 0));
      require(
          first != null
              && second != null
              && first.normal().equals(Point.normal(w, 2))
              && second.normal().equals(Point.normal(w, -2)),
          "Misaligned flange faces " + code);
      double top = gap + second.thickness(), bottom = -first.thickness();
      for (int i = 0; i < 8; i++) {
        String index = Integer.toString(i + 1);
        double x = 90 * Math.cos(i * Math.PI / 4), z = -90 * Math.sin(i * Math.PI / 4);
        require(
            first.holes().contains(Point.local(w, x, 0, z))
                && second.holes().contains(Point.local(w, x, gap, z)),
            "Misaligned bolt holes " + code);
        var lower = seated(code + "-WL" + index, "washer", x, bottom - 3, z);
        var upper = seated(code + "-WU" + index, "washer", x, top, z);
        var bolt = seated(code + "-B" + index, "hex-bolt", x, top + 3, z);
        var nut = seated(code + "-N" + index, "hex-nut", x, bottom - 16, z);
        require(
            lower.item().code().equals("PW-W-17")
                && lower.item().equals(upper.item())
                && nut.item().code().equals("PW-HN-M16")
                && bolt.item().code().equals("PW-HB-M16"),
            "Incorrect DN100 hardware " + code);
        double length = parameter(bolt.item(), "lengthMm");
        require(
            length >= top - bottom + 23
                && length - parameter(bolt.item(), "threadLengthMm") <= top - bottom + 6,
            "Insufficient thread engagement " + code);
      }
      hardware.remove(code + "-F1");
      hardware.remove(code + "-F2");
      hardware.remove(code + "-BLIND");
    }
  }
}
