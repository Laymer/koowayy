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
  private static final Set<String> HEATING_SYSTEMS =
      Set.of(
          Layout.PRIMARY,
          Layout.SECONDARY,
          Layout.TRANSFER,
          Layout.PRESSURE,
          Layout.STRUCTURE,
          Layout.MAINTENANCE,
          Layout.INSTRUMENTS);
  private static final Set<String> NUCLEAR_SYSTEMS =
      Set.of(
          "NPP-100",
          "NPP-200",
          "NPP-300",
          "NPP-400",
          "NPP-500",
          "NPP-600",
          "NPP-700",
          "NPP-800",
          "NPP-900",
          "NPP-1000");

  static StationInventory inspect(Station station) {
    boolean campus = station.properties("GRID").containsKey("energyFlow");
    boolean city = station.plantCode().equals(Station.CITY);
    var requiredSystems =
        switch (station.plantCode()) {
          case Station.CODE -> HEATING_SYSTEMS;
          case Station.CITY -> HarborCity.ROOTS;
          case Station.NUCLEAR -> campus ? NuclearCampus.ROOTS : NUCLEAR_SYSTEMS;
          default -> throw new IllegalArgumentException("Unknown station " + station.plantCode());
        };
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
    var sectors = new HashMap<String, Connections>();
    var areas = new HashMap<String, String>();
    var entities = new TreeMap<String, Object>();
    for (var a : hierarchy) {
      require(codes.add(a.code()), "Duplicate identifier " + a.code());
      boolean root = a.parent() == null;
      require(
          root == a.type().equals("SYSTEM")
              && (root ? requiredSystems.contains(a.code()) : systems.containsKey(a.parent())),
          "Unreachable assembly " + a.code());
      systems.put(a.code(), root ? a.code() : systems.get(a.parent()));
      String sector = campus || city ? systems.get(a.code()) : station.plantCode();
      var connections =
          sectors.computeIfAbsent(sector, k -> new Connections(k.equals(Station.CODE)));
      areas.put(a.code(), root || a.type().equals("GROUP") ? a.code() : areas.get(a.parent()));
      double[] world = transform(worlds.get(a.parent()), a.pose());
      worlds.put(a.code(), world);
      entities.put(a.code(), List.of(station.assemblyId(a.code()), a));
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
      sectors
          .get(campus || city ? system : station.plantCode())
          .add(p, transform(worlds.get(p.parent()), p.pose()), areas.get(p.parent()));
    }

    require(used.equals(stock.keySet()), "Unused definitions");
    require(counts.keySet().equals(requiredSystems), "Missing or empty system " + counts.keySet());
    require(
        city
            ? parts.size() >= 15000 && parts.size() <= 150000
            : campus
                ? parts.size() >= 150000 && parts.size() <= 250000
                : parts.size() >= 10000 && parts.size() <= 25000,
        "Invalid instance count " + parts.size());
    sectors.values().forEach(Connections::verify);
    // Sort keys recursively, including geometry maps. Keep poses local and hash definitions once.
    digest.update(JSON.writeValueAsBytes(stock));
    for (var item : stock.values()) digest.update(JSON.writeValueAsBytes(Ratings.of(item)));
    if (campus || city) {
      if (city) {
        for (String root : counts.keySet())
          digest.update(JSON.writeValueAsBytes(station.properties(root)));
      } else digest.update(JSON.writeValueAsBytes(station.properties("GRID")));
      entities.forEach(
          (code, entry) -> digest.update(JSON.writeValueAsBytes(List.of(code, entry))));
    } else digest.update(JSON.writeValueAsBytes(entities));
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

  /** DN100 connections use the attachment origins and axes from contracts/geometry. */
  private static final class Connections {
    final boolean heating;
    final HardwareClearance clearance = new HardwareClearance();
    final Map<String, double[]> joints = new LinkedHashMap<>();
    final Map<String, Station.Part> hardware = new HashMap<>();
    final Map<Point, Face> faces = new LinkedHashMap<>();
    final Map<Point, List<End>> ends = new LinkedHashMap<>();

    Connections(boolean heating) {
      this.heating = heating;
    }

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
            p.plantCode().equals(Station.CODE) && p.parent().equals("J-101")
                ? code.replace("-G01", "-G").replaceFirst("0([1-8])$", "$1")
                : code;
        require(hardware.put(key, p) == null, "Duplicate connection hardware " + code);
      }
      clearance.add(p, w);
      if (item.modelId() != null) return;
      boolean workshop = heating ? system.equals(Layout.MAINTENANCE) : system.endsWith("NPP-1000");
      if (workshop && item.generator().equals("flange") && !joints.containsKey(p.parent())) return;
      switch (item.generator()) {
        case "flange", "blind-flange" -> {
          face(p, w, 0, 0, 2, "");
          if (item.generator().equals("flange") && !workshop)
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
      joints.forEach(this::joint);
      clearance.verify();
      if (heating) heatingTerminals();
      if (!faces.isEmpty())
        throw new IllegalArgumentException(
            "Unmatched flange " + faces.values().iterator().next().code());
      if (!hardware.isEmpty())
        throw new IllegalArgumentException(
            "Unexpected joint hardware " + hardware.keySet().iterator().next());
      ends.forEach((point, pair) ->
          require(
              pair.size() == 2
                  && pair.getFirst().normal().equals(pair.getLast().normal().opposite()),
              "Unmatched pipe connection " + point + " " + pair));
    }

    // Only the heating hall has these utility connections and free discharge points.
    void heatingTerminals() {
      for (int side : new int[] {-1, 1})
        for (int z : new int[] {-9570, -9130}) {
          var terminal = faces.remove(Point.at(side * 18000, 4200, z));
          require(
              terminal != null && terminal.normal().equals(Point.at(side, 0, 0)),
              "Misaligned utility terminal " + z);
        }
      for (int z : new int[] {Layout.PRIMARY_SUPPLY_Z, Layout.SECONDARY_SUPPLY_Z})
        boundary(-16000, 2000, z, -1);
      for (int z : new int[] {Layout.PRIMARY_RETURN_Z, Layout.SECONDARY_RETURN_Z})
        boundary(-16000, 440, z, -1);
      boundary(15300, 100, 4350, -2);
      boundary(12700, 100, 6550, -2);
      boundary(16300, 0, 8600, -2);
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
