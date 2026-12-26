package com.laymer.koowayy.bootstrap.station;

import java.math.BigDecimal;
import java.util.Map;

/** DN100 route and joint templates. All distances in mm in the parent assembly's local frame. */
final class Pipework {
  private static final double OD = 114.3;
  private static final double WALL = 3.6;
  private static final int PLATE = 20;
  private static final int SEAL = 2;
  private static final int HALF_JOINT = PLATE + SEAL / 2;
  private static final int BOLT_CIRCLE = 180;
  private static final int HOLES = 8;
  private static final int BOLT_LENGTH = 70;
  private static final int THREAD_LENGTH = 44;
  private static final int NUT_HEIGHT = 13;
  private static final int WASHER_HEIGHT = 3;
  private static final int PITCH = 2;
  private static final double HEX_SPAN = 2 * 24 / StrictMath.sqrt(3);
  private static final int SADDLE_LENGTH = 200;
  private static final int SADDLE_PLATE = 8;
  private static final int MAX_SPAN = 2500;

  private static final Stock FLANGE =
      Stock.generated(
          "PW-FL-DN100",
          "Flange DN100",
          "STEEL",
          220,
          220,
          PLATE,
          4.3,
          "flange",
          Map.of(
              "outerDiameterMm",
              220,
              "boreDiameterMm",
              107.1,
              "thicknessMm",
              PLATE,
              "boltCircleDiameterMm",
              BOLT_CIRCLE,
              "boltHoleCount",
              HOLES,
              "boltHoleDiameterMm",
              18));
  private static final Stock GASKET =
      Stock.generated(
          "PW-G-DN100",
          "Ring gasket DN100",
          "EPDM",
          162,
          162,
          SEAL,
          0.024,
          "gasket",
          Map.of("innerDiameterMm", 115, "outerDiameterMm", 162, "thicknessMm", SEAL));
  private static final Stock BOLT =
      Stock.generated(
          "PW-HB-M16",
          "Hex bolt M16 × 70",
          "ZINC",
          HEX_SPAN,
          24,
          BOLT_LENGTH + 10,
          0.145,
          "hex-bolt",
          Map.of(
              "threadDiameterMm",
              16,
              "lengthMm",
              BOLT_LENGTH,
              "threadLengthMm",
              THREAD_LENGTH,
              "pitchMm",
              PITCH,
              "headAcrossFlatsMm",
              24,
              "headHeightMm",
              10));
  private static final Stock NUT =
      Stock.generated(
          "PW-HN-M16",
          "Hex nut M16",
          "ZINC",
          HEX_SPAN,
          24,
          NUT_HEIGHT,
          0.031,
          "hex-nut",
          Map.of(
              "threadDiameterMm",
              16,
              "heightMm",
              NUT_HEIGHT,
              "acrossFlatsMm",
              24,
              "pitchMm",
              PITCH));
  private static final Stock WASHER =
      Stock.generated(
          "PW-W-17",
          "Plain washer 17 mm",
          "ZINC",
          30,
          30,
          WASHER_HEIGHT,
          0.0113,
          "washer",
          Map.of("innerDiameterMm", 17, "outerDiameterMm", 30, "thicknessMm", WASHER_HEIGHT));

  private Pipework() {}

  /**
   * Endpoints mark sealing faces when flanged or bare pipe ends otherwise. Internal joints are
   * centred at equal intervals. Set supportHeight to zero for a run without saddles.
   */
  static void run(
      Station s,
      String parent,
      String code,
      String material,
      Pose start,
      Pose end,
      int spools,
      boolean flangeStart,
      boolean flangeEnd,
      double supportHeight) {
    double dx = end.x() - start.x();
    double dy = end.y() - start.y();
    double dz = end.z() - start.z();
    double length = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
    if (!Double.isFinite(length)
        || (dx != 0 ? 1 : 0) + (dy != 0 ? 1 : 0) + (dz != 0 ? 1 : 0) != 1
        || spools < 1) {
      throw new IllegalArgumentException("Expected a nonzero axial run and positive spool count");
    }
    var axis = new Axis(dx / length, dy / length, dz / length);
    Stock saddle = null;
    if (supportHeight != 0) {
      if (dy != 0
          || !Double.isFinite(supportHeight)
          || supportHeight <= OD / 2 + 2 * SADDLE_PLATE) {
        throw new IllegalArgumentException("Saddles need a horizontal pipe and clearance below it");
      }
      saddle = saddle(supportHeight);
    }

    double bay = length / spools;
    int first = flangeStart ? PLATE : 0;
    int last = flangeEnd ? PLATE : 0;
    int maxTrim =
        switch (spools) {
          case 1 -> first + last;
          case 2 -> HALF_JOINT + Math.max(first, last);
          default -> 2 * HALF_JOINT;
        };
    // Allow room for protruding bolts at both ends, including beside the saddle.
    if (bay - maxTrim < (saddle == null ? 50 : SADDLE_LENGTH + 60)) {
      throw new IllegalArgumentException("Spool too short for its connections and supports");
    }

    s.assembly(
        parent,
        code,
        "DN100 pipe run " + code,
        "PIPE_RUN",
        Pose.at(start.x(), start.y(), start.z()));
    if (flangeStart) s.part(code, "START", FLANGE, axis.along(0, -1));
    if (flangeEnd) s.part(code, "END", FLANGE, axis.along(length, 1));
    for (int i = 0; i < spools; i++) {
      int trim = i == 0 ? first : HALF_JOINT;
      double from = i * bay + trim;
      double clear = bay - trim - (i == spools - 1 ? last : HALF_JOINT);
      String spool = "S" + (i + 1);
      s.part(code, spool, pipe(material, clear), axis.along(from, 1));
      if (i > 0) joint(s, code, code + "-J" + i, axis.along(i * bay - SEAL / 2.0, 1));
      if (saddle != null) {
        // The last and first half-spans on adjoining spools straddle the full joint.
        int count = (int) Math.ceil(clear / (MAX_SPAN - 2 * HALF_JOINT));
        for (int j = 0; j < count; j++) {
          double at = from + (j + 0.5) * clear / count;
          var base = new Pose(axis.x * at, -supportHeight, axis.z * at, 0, dx == 0 ? 90 : 0, 0);
          s.part(code, spool + "-SUP" + (j + 1), saddle, base);
        }
      }
    }
  }

  /** First sealing face at local zero, facing the second flange along +Y. */
  static void joint(Station s, String parent, String code, Pose firstFace) {
    hardware(s, parent, code, firstFace, PLATE, PLATE);
    s.part(code, "F1", FLANGE, Pose.ORIGIN);
    s.part(code, "F2", FLANGE, new Pose(0, SEAL, 0, 180, 0, 0));
  }

  /** Add just the gasket and fasteners for two existing mating DN100 flanges. */
  static void hardware(
      Station s,
      String parent,
      String code,
      Pose firstFace,
      double firstThickness,
      double secondThickness) {
    double lower = -firstThickness - WASHER_HEIGHT;
    double upper = SEAL + secondThickness;
    double head = upper + WASHER_HEIGHT;
    double grip = head - lower;
    if (!(firstThickness > 0
        && secondThickness > 0
        && grip >= BOLT_LENGTH - THREAD_LENGTH
        && grip + NUT_HEIGHT + 2 * PITCH <= BOLT_LENGTH)) {
      throw new IllegalArgumentException("M16 × 70 bolt cannot seat nut with two pitches exposed");
    }
    s.assembly(parent, code, "DN100 flange connection " + code, "JOINT", firstFace);
    s.part(code, "G", GASKET, Pose.ORIGIN);
    for (int i = 0; i < HOLES; i++) {
      double angle = 360.0 * i / HOLES;
      double x = BOLT_CIRCLE / 2.0 * StrictMath.cos(StrictMath.toRadians(angle));
      double z = -BOLT_CIRCLE / 2.0 * StrictMath.sin(StrictMath.toRadians(angle));
      int index = i + 1;
      s.part(code, "B" + index, BOLT, new Pose(x, head, z, 0, angle, 0));
      s.part(code, "WU" + index, WASHER, new Pose(x, upper, z, 0, angle, 0));
      s.part(code, "WL" + index, WASHER, new Pose(x, lower, z, 0, angle, 0));
      s.part(code, "N" + index, NUT, new Pose(x, lower - NUT_HEIGHT, z, 0, angle, 0));
    }
  }

  private static Stock pipe(String material, double length) {
    double area = Math.PI * WALL * (OD - WALL);
    return Stock.generated(
        "PW-DN100-" + material + "-" + size(length),
        "DN100 spool " + length + " mm",
        material,
        OD,
        OD,
        length,
        area * length * 7.85e-6,
        "straight-pipe",
        Map.of("outerDiameterMm", OD, "wallThicknessMm", WALL, "lengthMm", length));
  }

  private static Stock saddle(double height) {
    double radius = OD / 2;
    double plates =
        150 + height - radius - 2 * SADDLE_PLATE + Math.PI * (2 * radius + SADDLE_PLATE) / 3;
    return Stock.generated(
        "PW-SADDLE-" + size(height),
        "DN100 saddle " + height + " mm",
        "STEEL",
        SADDLE_LENGTH,
        150,
        height - radius / 2,
        plates * SADDLE_PLATE * SADDLE_LENGTH * 7.85e-6,
        "pipe-support",
        Map.of(
            "pipeDiameterMm",
            OD,
            "axisHeightMm",
            height,
            "widthMm",
            150,
            "lengthMm",
            SADDLE_LENGTH,
            "plateThicknessMm",
            SADDLE_PLATE));
  }

  private static String size(double mm) {
    return BigDecimal.valueOf(mm).stripTrailingZeros().toPlainString().replace('.', 'P');
  }

  private record Axis(double x, double y, double z) {
    Pose along(double at, int direction) {
      return new Pose(
          x * at,
          y * at,
          z * at,
          y * direction < 0 ? 180 : z * direction * 90,
          0,
          -x * direction * 90);
    }
  }
}
