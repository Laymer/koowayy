package com.laymer.koowayy.bootstrap.station;

import java.util.Map;

/** Connections along the local +Y axis of a valve, with a 2 mm seal on each side. */
final class Valves {
  private Valves() {}

  private static final int LENGTH = 230;
  private static final int SEAL = 2;
  private static final Stock BODY =
      Stock.generated(
          "V-DN100",
          "DN100 isolation valve",
          "IRON",
          270,
          220,
          LENGTH,
          19,
          "ball-valve-body",
          Map.of(
              "boreDiameterMm",
              100,
              "lengthMm",
              LENGTH,
              "bodyDiameterMm",
              190,
              "flangeDiameterMm",
              220,
              "flangeThicknessMm",
              20,
              "boltCircleDiameterMm",
              180,
              "boltHoleCount",
              8,
              "boltHoleDiameterMm",
              18,
              "stemDiameterMm",
              24,
              "stemHeightMm",
              160));
  private static final Stock WHEEL =
      Stock.generated(
          "V-WHEEL-250",
          "Valve handwheel",
          "SUPPLY",
          250,
          250,
          35,
          2.4,
          "handwheel",
          Map.of(
              "outerDiameterMm",
              250,
              "rimDiameterMm",
              22,
              "hubDiameterMm",
              50,
              "hubHeightMm",
              35,
              "boreDiameterMm",
              24,
              "spokeCount",
              5));

  static void inline(
      Station s, String parent, String code, Pose start, Pose end, String material, int spools) {
    double x = end.x() - start.x(), y = end.y() - start.y(), z = end.z() - start.z();
    double length = Math.abs(x) + Math.abs(y) + Math.abs(z);
    if ((x == 0 ? 0 : 1) + (y == 0 ? 0 : 1) + (z == 0 ? 0 : 1) != 1 || length < 900)
      throw new IllegalArgumentException("Expected axial valve run of at least 900 mm");
    // Turn the stem upward for horizontal lines while preserving the circular bolt pattern.
    Pose placement =
        new Pose(
            start.x(),
            start.y(),
            start.z(),
            x > 0 || y < 0 ? 180 : 90 * Math.signum(z),
            90 * Math.signum(z),
            -90 * Math.signum(x));
    s.assembly(parent, code, "Isolation valve group", "VALVE_GROUP", placement);
    double face = (length - LENGTH) / 2;
    Pipework.run(
        s,
        code,
        code + "-IN",
        material,
        Pose.ORIGIN,
        Pose.at(0, face - SEAL, 0),
        spools,
        false,
        true,
        0);
    Pipework.hardware(s, code, code + "-J-IN", Pose.at(0, face - SEAL, 0), 20, 20);
    s.part(code, "BODY", BODY, Pose.at(0, face, 0));
    s.part(code, "WHEEL", WHEEL, new Pose(148, length / 2, 0, 0, 0, -90));
    Pipework.hardware(s, code, code + "-J-OUT", Pose.at(0, face + LENGTH, 0), 20, 20);
    Pipework.run(
        s,
        code,
        code + "-OUT",
        material,
        Pose.at(0, face + LENGTH + SEAL, 0),
        Pose.at(0, length, 0),
        spools,
        true,
        false,
        0);
  }

  static void elbow(Station s, String parent, String suffix, Pose pose, String material) {
    s.part(
        parent,
        suffix,
        Stock.generated(
            "EL-100-" + material,
            "DN100 long radius elbow",
            material,
            207.15,
            114.3,
            207.15,
            2.32,
            "pipe-elbow",
            Map.of(
                "outerDiameterMm",
                114.3,
                "wallThicknessMm",
                3.6,
                "bendRadiusMm",
                150,
                "angleDegrees",
                90)),
        pose);
  }
}
