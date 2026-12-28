package com.laymer.koowayy.geometry;

import tools.jackson.databind.JsonNode;

/**
 * Cross-field checks for the renderer's local shapes, after JSON Schema validates individual
 * fields.
 */
record GeneratorDimensions(JsonNode parameters) {
  /** Height of one rack unit according to EIA-310. */
  private static final double RACK_UNIT_MM = 44.45;

  private double mm(String field) {
    return parameters.get(field + "Mm").doubleValue();
  }

  private int count(String field) {
    return parameters.get(field + "Count").intValue();
  }

  boolean valid(String version) {
    for (var value : parameters) {
      if (value.isNumber() && (!Double.isFinite(value.doubleValue()) || value.doubleValue() <= 0))
        return false;
    }
    return switch (version) {
      case "washer-v1", "gasket-v1" -> mm("innerDiameter") < mm("outerDiameter");
      case "hex-bolt-v1" ->
          thread()
              && mm("threadLength") <= mm("length")
              && mm("threadDiameter") < mm("headAcrossFlats");
      case "hex-nut-v1" -> thread() && mm("threadDiameter") < mm("acrossFlats");
      case "threaded-rod-v1" -> thread();
      case "socket-screw-v1" ->
          thread()
              && mm("threadLength") <= mm("length")
              && mm("threadDiameter") < mm("headDiameter")
              && mm("socketDepth") < mm("headHeight")
              && 2 * mm("socketAcrossFlats") / Math.sqrt(3) < mm("headDiameter");
      case "flange-v1" -> flange(mm("boreDiameter"));
      case "flange-v2" -> weldNeck();
      case "blind-flange-v1" -> flange(0);
      case "straight-pipe-v1" -> 2 * mm("wallThickness") < mm("outerDiameter");
      case "pipe-elbow-v1" ->
          2 * mm("wallThickness") < mm("outerDiameter")
              && mm("bendRadius") > mm("outerDiameter") / 2;
      case "pipe-tee-v1" ->
          mm("branchOuterDiameter") <= mm("mainOuterDiameter")
              && 2 * mm("wallThickness") < mm("branchOuterDiameter")
              && mm("length") > mm("branchOuterDiameter")
              && mm("branchLength") > mm("mainOuterDiameter") / 2;
      case "pipe-reducer-v1" ->
          2 * mm("wallThickness") < Math.min(mm("inletOuterDiameter"), mm("outletOuterDiameter"));
      case "shell-course-v1" ->
          2 * mm("wallThickness") < Math.min(mm("bottomDiameter"), mm("topDiameter"));
      case "pipe-support-v1" -> {
        double outer = mm("pipeDiameter") / 2 + mm("plateThickness");
        yield mm("axisHeight") - outer > mm("plateThickness")
            && outer * Math.sin(Math.PI / 3) <= mm("width") / 2;
      }
      case "pipe-clamp-v1" -> mm("boltHoleDiameter") < Math.min(mm("earLength"), mm("width"));
      case "steel-beam-v1" -> {
        var section = parameters.get("section").asString();
        yield (section.equals("BOX") ? 2 : 1) * mm("webThickness") < mm("width")
            && (section.equals("L") ? 1 : 2) * mm("flangeThickness") < mm("height");
      }
      case "steel-column-v1" ->
          mm("webThickness") < mm("width") && 2 * mm("flangeThickness") < mm("depth");
      case "baseplate-v1" ->
          holesFit(mm("length"), mm("holeSpacingX"), mm("holeDiameter"))
              && holesFit(mm("width"), mm("holeSpacingZ"), mm("holeDiameter"));
      case "support-bracket-v1" ->
          mm("thickness") < mm("depth")
              && mm("width") / 2 > mm("holeDiameter") + mm("thickness")
              && mm("height") > mm("holeDiameter") + 2 * mm("thickness");
      case "stair-tread-v1" ->
          count("bar") * mm("barWidth") < mm("depth") && 2 * mm("barWidth") < mm("width");
      case "concrete-slab-v1", "railing-segment-v1" -> true;
      case "ball-valve-body-v1" -> ballValve();
      case "pressure-relief-valve-v1" -> reliefValve();
      case "handwheel-v1" -> handwheel();
      case "electric-motor-v1" ->
          mm("shaftDiameter") < mm("frameDiameter") - 2 * mm("finHeight")
              && mm("axisHeight") >= mm("frameDiameter") / 2
              && mm("footLength") <= mm("length")
              && mm("footThickness") < mm("axisHeight");
      case "round-cover-v1" -> mm("wallThickness") < Math.min(mm("outerDiameter") / 2, mm("depth"));
      case "box-enclosure-v1" -> mm("lidThickness") < mm("height");
      case "pressure-vessel-v1" -> 2 * mm("headDepth") <= mm("length");
      case "pressure-gauge-v1" ->
          mm("stemDiameter") < Math.min(mm("depth"), 0.4 * mm("dialDiameter"));
      case "exchanger-plate-v1" -> exchangerPorts();
      case "exchanger-frame-v1" -> exchangerPorts() && rodHoles();
      case "pump-casing-v1" -> pump();
      case "rack-frame-v1" ->
          2 * mm("postWidth") < mm("depth")
              && mm("railWidth") < mm("railSpacing")
              && mm("railSpacing") + mm("railWidth") <= mm("width") - 2 * mm("postWidth")
              && 2 * (mm("railInset") + mm("railWidth")) <= mm("depth")
              && (mm("height") - count("unit") * RACK_UNIT_MM) / 2 >= mm("postWidth");
      case "server-chassis-v1" -> {
        double slot = mm("slotHeight");
        yield mm("earThickness") < mm("bezelDepth")
            && (mm("slotSpacing") - slot) / 2 > mm("bodyWidth") / 2
            && mm("slotSpacing") < mm("width")
            && mm("slotOffset") - slot / 2 > 0
            && mm("slotOffset") + slot / 2 < mm("height");
      }
      case "cable-tray-v1" ->
          mm("width") / 2 - mm("thickness") > 0
              && mm("rungHeight") < mm("height")
              && count("rung") * mm("rungWidth") < mm("length");
      case "fan-rotor-v1" ->
          mm("boreDiameter") < mm("hubDiameter")
              && mm("hubDiameter") / 2 < 0.9 * (mm("outerDiameter") / 2 - mm("ringThickness"));
      default -> false;
    };
  }

  private boolean thread() {
    return mm("pitch") < mm("threadDiameter");
  }

  private static boolean holesFit(double span, double spacing, double diameter) {
    return spacing > diameter && spacing + diameter < span;
  }

  private static boolean boltHoles(
      double outer, double bore, double circle, double hole, int count) {
    return circle - hole > bore
        && circle + hole < outer
        && (count == 1 || circle * Math.sin(Math.PI / count) > hole);
  }

  private boolean flange(double bore) {
    return boltHoles(
        mm("outerDiameter"),
        bore,
        mm("boltCircleDiameter"),
        mm("boltHoleDiameter"),
        count("boltHole"));
  }

  private boolean weldNeck() {
    double bore = mm("boreDiameter");
    return bore < mm("neckDiameter")
        && mm("neckDiameter") <= mm("hubDiameter")
        && bore < mm("raisedFaceDiameter")
        && mm("raisedFaceHeight") < mm("thickness")
        && flange(Math.max(mm("hubDiameter"), mm("raisedFaceDiameter")));
  }

  private boolean exchangerPorts() {
    return holesFit(mm("height"), mm("portSpacingY"), mm("portDiameter"))
        && holesFit(mm("width"), mm("portSpacingZ"), mm("portDiameter"));
  }

  private boolean rodHoles() {
    double rod = mm("rodHoleDiameter");
    int count = count("rodHole");
    if (3 * rod >= mm("width") || count * rod >= mm("height")) return false;
    // Symmetry means only the nearer column and the nearest row can hit a port.
    double dz = (mm("width") - mm("portSpacingZ")) / 2 - rod;
    double y = (mm("height") - mm("portSpacingY")) / 2;
    double step = mm("height") / count;
    double dy = y - (Math.floor(y / step) + 0.5) * step;
    return Math.hypot(dy, dz) > (mm("portDiameter") + rod) / 2;
  }

  private boolean handwheel() {
    double hub = mm("hubDiameter") / 2;
    double bore = mm("boreDiameter") / 2;
    double rim = mm("rimDiameter");
    if (bore >= hub || hub + rim >= mm("outerDiameter") / 2) return false;
    double start = (bore + hub) / 2;
    double spoke =
        Math.min(0.35 * Math.min(rim, mm("hubHeight")), 0.9 * Math.sqrt(hub * hub - start * start));
    return count("spoke") == 1 || hub * Math.sin(Math.PI / count("spoke")) > spoke;
  }

  private record CastFlange(double outer, double bore, double circle, double hole, int count) {
    boolean fits(double body) {
      // The finest polygonal rim has 1024 sides. Holes must clear its inscribed circle.
      return bore < body && boltHoles(outer * Math.cos(Math.PI / 1024), bore, circle, hole, count);
    }

    double neckRadius(double body) {
      return (bore + Math.min(circle - hole, body)) / 4;
    }
  }

  private boolean ballValve() {
    double body = mm("bodyDiameter");
    var flange =
        new CastFlange(
            mm("flangeDiameter"),
            mm("boreDiameter"),
            mm("boltCircleDiameter"),
            mm("boltHoleDiameter"),
            count("boltHole"));
    if (!flange.fits(body)) return false;
    double span = mm("length") - 2 * mm("flangeThickness");
    double inner = 0.7 * flange.bore / 2 + 0.3 * flange.neckRadius(body);
    double stemStart = 0.7 * inner + 0.3 * body / 2;
    double stem = mm("stemDiameter") / 2;
    return stem < 0.3 * span
        && mm("stemHeight") > body / 2
        && Math.hypot(stem, stemStart) < 0.97 * body / 2;
  }

  private boolean reliefValve() {
    double housing = mm("housingDiameter");
    var flange =
        new CastFlange(
            mm("flangeDiameter"),
            mm("nominalDiameter"),
            mm("flangeBoltCircleDiameter"),
            mm("flangeBoltHoleDiameter"),
            count("flangeBolt"));
    double thickness = mm("flangeThickness");
    double outletBack = mm("outletReach") - thickness;
    double y = mm("outletHeight");
    return flange.fits(housing)
        && outletBack > housing / 2
        && y - flange.neckRadius(housing) > thickness
        && y >= flange.outer / 2
        && (outletBack > flange.outer / 2 || y - flange.outer / 2 > thickness)
        && mm("height") >= y + flange.outer / 2;
  }

  private CastFlange nozzle(String side) {
    return new CastFlange(
        mm(side + "FlangeDiameter"),
        mm(side + "BoreDiameter"),
        mm(side + "BoltCircleDiameter"),
        mm(side + "BoltHoleDiameter"),
        count(side + "BoltHole"));
  }

  private boolean pump() {
    double casing = mm("casingDiameter");
    var suction = nozzle("suction");
    var discharge = nozzle("discharge");
    double axis = mm("axisHeight");
    double inletBack = mm("suctionReach") - mm("flangeThickness");
    double outletBack = mm("dischargeHeight") - mm("flangeThickness");
    return suction.fits(casing)
        && discharge.fits(casing)
        && inletBack >= mm("casingWidth") / 2
        && outletBack > axis + 1.01 * casing / 2
        && axis >= Math.max(casing, suction.outer) / 2
        && inletBack > discharge.neckRadius(casing)
        && (inletBack > discharge.outer / 2 || outletBack > axis + suction.outer / 2);
  }
}
