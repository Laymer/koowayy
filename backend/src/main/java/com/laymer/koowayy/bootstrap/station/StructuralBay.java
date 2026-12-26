package com.laymer.koowayy.bootstrap.station;

import java.util.Map;

/** Welded perimeter bays and free-standing pipe racks. Local Y = 0 is the foundation surface. */
final class StructuralBay {
  private static final double STEEL_KG_PER_MM3 = 7.85e-6;
  private static final Section HALL_POST = new Section(300, 240, 10, 16);
  private static final Section HALL_BEAM = new Section(320, 160, 9, 14);
  private static final Section RACK_POST = new Section(160, 140, 6, 8);
  private static final Section RACK_BEAM = new Section(160, 90, 6, 9);
  private static final Foot HALL_FOOT = new Foot(500, 400, 30, 400, 320, 28, 24, 250, 190);
  private static final Foot RACK_FOOT = new Foot(280, 260, 18, 220, 200, 18, 16, 160, 120);

  private StructuralBay() {}

  /** Six 6 m bays on each side and four 5.5 m end bays, leaving the roof open. */
  static void hall(Station s, String parent) {
    String frame = "HALL-501";
    s.assembly(parent, frame, "Open hall frame", "STRUCTURE", Pose.ORIGIN);
    int top = 9000;
    int centre = top - HALL_BEAM.depth / 2;
    var longitudinal = HALL_BEAM.beam(6000 - HALL_POST.depth);
    // End beams reach the column web between its flanges.
    var transverse = HALL_BEAM.beam(5500 - HALL_POST.web);
    for (int side : new int[] {-1, 1}) {
      String row = side < 0 ? "A" : "B";
      int z = side * 11000;
      for (int i = 0; i <= 6; i++) {
        int x = -18000 + 6000 * i;
        post(s, frame, row + i, x, z, top, HALL_POST, HALL_FOOT);
        if (i < 6) {
          s.part(
              frame, "SIDE-" + row + i, longitudinal, Pose.at(x + HALL_POST.depth / 2, centre, z));
        }
      }

      int x = side * 18000;
      for (int i = 0; i < 4; i++) {
        int start = -11000 + 5500 * i;
        // Corner posts already belong to the side rows.
        if (i > 0) post(s, frame, "END-" + row + i, x, start, top, HALL_POST, HALL_FOOT);
        s.part(
            frame,
            "GIRT-" + row + i,
            transverse,
            new Pose(x, centre, start + HALL_POST.web / 2, 0, -90, 0));
      }
    }
  }

  /** Repeats along +X. Width measures between the post axes, height to the top of the cap. */
  static void rack(
      Station s,
      String parent,
      String code,
      Pose origin,
      int bays,
      int spacing,
      int width,
      int height) {
    int postTop = height - RACK_BEAM.depth;
    if (bays < 1
        || spacing < RACK_FOOT.length
        || width < RACK_FOOT.width
        || height <= RACK_FOOT.thickness + 2 * RACK_BEAM.depth) {
      throw new IllegalArgumentException(
          "Invalid rack spans or insufficient clearance for bases and beams");
    }
    s.assembly(parent, code, "Pipe rack " + code, "PIPE_RACK", origin);
    var cap = RACK_BEAM.beam(Math.addExact(width, RACK_POST.width));
    var stringer = RACK_BEAM.beam(spacing - RACK_POST.depth);
    // A row of n spans has exactly n + 1 frames, including both endpoints.
    for (int i = 0; i <= bays; i++) {
      double x = (double) i * spacing;
      s.part(
          code,
          "CAP-" + i,
          cap,
          new Pose(x, postTop + RACK_BEAM.depth / 2, -cap.length() / 2, 0, -90, 0));
      for (int side : new int[] {-1, 1}) {
        String tag = (side < 0 ? "A" : "B") + i;
        double z = side * width / 2.0;
        post(s, code, tag, x, z, postTop, RACK_POST, RACK_FOOT);
        if (i < bays) {
          s.part(
              code,
              "STRINGER-" + tag,
              stringer,
              Pose.at(x + RACK_POST.depth / 2, postTop - RACK_BEAM.depth / 2, z));
        }
      }
    }
  }

  private static void post(
      Station s,
      String frame,
      String tag,
      double x,
      double z,
      int top,
      Section section,
      Foot foot) {
    String code = frame + "-POST-" + tag;
    s.assembly(frame, code, "Column " + tag, "COLUMN", Pose.at(x, 0, z));
    s.part(code, "COLUMN", section.column(top - foot.thickness), Pose.at(0, foot.thickness, 0));
    s.part(code, "PLATE", foot.plate(), Pose.ORIGIN);
    int index = 0;
    for (int dx : new int[] {-1, 1}) {
      for (int dz : new int[] {-1, 1}) {
        foot.anchor(s, code, ++index, dx * foot.spacingX / 2, dz * foot.spacingZ / 2);
      }
    }
  }

  private record Section(int depth, int width, int web, int flange) {
    double mass(int length) {
      double area = 2 * flange * width + (depth - 2 * flange) * web;
      return area * length * STEEL_KG_PER_MM3;
    }

    Stock beam(int length) {
      return Stock.generated(
          "ST-BEAM-" + depth + "-" + length,
          "I-beam " + depth + " × " + length + " mm",
          "FRAME",
          length,
          width,
          depth,
          mass(length),
          "steel-beam",
          Map.of(
              "section",
              "I",
              "heightMm",
              depth,
              "widthMm",
              width,
              "webThicknessMm",
              web,
              "flangeThicknessMm",
              flange,
              "lengthMm",
              length));
    }

    Stock column(int height) {
      return Stock.generated(
          "ST-COLUMN-" + depth + "-" + height,
          "I-column " + depth + " × " + height + " mm",
          "FRAME",
          depth,
          width,
          height,
          mass(height),
          "steel-column",
          Map.of(
              "depthMm",
              depth,
              "widthMm",
              width,
              "webThicknessMm",
              web,
              "flangeThicknessMm",
              flange,
              "heightMm",
              height));
    }
  }

  private record Foot(
      int length,
      int width,
      int thickness,
      int spacingX,
      int spacingZ,
      int hole,
      int diameter,
      int rodLength,
      int embedment) {
    Stock plate() {
      double area = length * width - Math.PI * hole * hole;
      return Stock.generated(
          "ST-PLATE-" + length,
          "Column baseplate " + length + " × " + width + " mm",
          "FRAME",
          length,
          width,
          thickness,
          area * thickness * STEEL_KG_PER_MM3,
          "baseplate",
          Map.of(
              "lengthMm",
              length,
              "widthMm",
              width,
              "thicknessMm",
              thickness,
              "holeSpacingXMm",
              spacingX,
              "holeSpacingZMm",
              spacingZ,
              "holeDiameterMm",
              hole));
    }

    void anchor(Station s, String parent, int index, int x, int z) {
      String thread = "M" + diameter;
      int pitch = diameter == 24 ? 3 : 2;
      int outer = diameter == 24 ? 44 : 30;
      int inner = diameter == 24 ? 26 : 17;
      int washerHeight = diameter == 24 ? 4 : 3;
      int nutHeight = diameter == 24 ? 19 : 13;
      int flats = diameter == 24 ? 36 : 24;
      double corners = 2 * flats / Math.sqrt(3);
      double rodArea = Math.PI * diameter * diameter / 4;
      double washerArea = Math.PI * (outer * outer - inner * inner) / 4;
      double nutArea = Math.sqrt(3) * flats * flats / 2 - rodArea;
      var rod =
          Stock.generated(
              "ST-ROD-" + thread,
              "Foundation anchor " + thread,
              "ZINC",
              diameter,
              diameter,
              rodLength,
              rodArea * rodLength * STEEL_KG_PER_MM3,
              "threaded-rod",
              Map.of("threadDiameterMm", diameter, "pitchMm", pitch, "lengthMm", rodLength));
      var washer =
          Stock.generated(
              "ST-WASHER-" + thread,
              "Anchor washer " + thread,
              "ZINC",
              outer,
              outer,
              washerHeight,
              washerArea * washerHeight * STEEL_KG_PER_MM3,
              "washer",
              Map.of(
                  "innerDiameterMm", inner, "outerDiameterMm", outer, "thicknessMm", washerHeight));
      var nut =
          Stock.generated(
              "ST-NUT-" + thread,
              "Anchor nut " + thread,
              "ZINC",
              corners,
              flats,
              nutHeight,
              nutArea * nutHeight * STEEL_KG_PER_MM3,
              "hex-nut",
              Map.of(
                  "threadDiameterMm",
                  diameter,
                  "pitchMm",
                  pitch,
                  "heightMm",
                  nutHeight,
                  "acrossFlatsMm",
                  flats));
      s.part(parent, "ROD-" + index, rod, Pose.at(x, -embedment, z));
      s.part(parent, "WASHER-" + index, washer, Pose.at(x, thickness, z));
      s.part(parent, "NUT-" + index, nut, Pose.at(x, thickness + washerHeight, z));
    }
  }
}
