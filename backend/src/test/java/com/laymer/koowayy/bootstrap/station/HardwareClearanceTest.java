package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.laymer.koowayy.scene.SceneMath;
import java.util.Map;
import org.junit.jupiter.api.Test;

class HardwareClearanceTest {
  private static final double UNIT = 44.45;
  private static final Stock SCREW =
      Stock.generated(
          "SCREW-M6",
          "Rack screw",
          "ZINC",
          10,
          10,
          26,
          0.01,
          "socket-screw",
          Map.of(
              "threadDiameterMm", 6,
              "lengthMm", 20,
              "threadLengthMm", 20,
              "pitchMm", 1,
              "headDiameterMm", 10,
              "headHeightMm", 6,
              "socketAcrossFlatsMm", 5,
              "socketDepthMm", 3));
  private static final Stock RACK =
      Stock.generated(
          "RACK",
          "Rack",
          "FRAME",
          1200,
          600,
          2200,
          120,
          "rack-frame",
          Map.of(
              "widthMm", 600,
              "depthMm", 1200,
              "heightMm", 2200,
              "postWidthMm", 40,
              "railSpacingMm", 465,
              "railWidthMm", 16,
              "railInsetMm", 100,
              "unitCount", 42));
  private static final double FIRST_UNIT = (2200 - 42 * UNIT) / 2;

  private static double[] world(Pose pose) {
    return SceneMath.local(pose.x(), pose.y(), pose.z(), pose.rx(), pose.ry(), pose.rz());
  }

  private static void place(HardwareClearance check, Stock stock, Pose pose) {
    check.add(new Station.Part(Station.CODE, "FRAME", stock.code(), stock, pose), world(pose));
  }

  private static void rejects(HardwareClearance check, String body) {
    assertThatIllegalArgumentException()
        .isThrownBy(check::verify)
        .withMessageContaining("Hardware clearance PW-HB-M16 and " + body);
  }

  @Test
  void oldSaddlePositionIntersectsTheBottomBoltOfTheDischargeJoint() {
    var station = FullStation.generate();
    var support =
        station.parts().stream()
            .filter(p -> p.code().equals("P-301-DISCHARGE-SUP-3250"))
            .findFirst()
            .orElseThrow();
    assertThat(support.pose().z()).isEqualTo(-3100);
    StationInventory.inspect(station);
    // The bolt tip is 3346.25 mm from the pump. The former web reached 3350 mm.
    station.part(support.parent(), "OLD", support.item(), new Pose(0, 0, -3250, 0, 90, 0));
    assertThatIllegalArgumentException()
        .isThrownBy(() -> StationInventory.inspect(station))
        .withMessageContaining("P-301-DISCHARGE-ISOLATION-OUT-J1-B5 and P-301-DISCHARGE-OLD");
  }

  @Test
  void bendUsesItsSweptPathInsteadOfItsRectangularBounds() {
    var station = Layout.systems();
    Valves.elbow(station, Layout.PRIMARY, "TURN", Pose.ORIGIN, "SUPPLY");
    var elbow = station.parts().getFirst().item();
    var check = new HardwareClearance();
    place(check, elbow, Pose.ORIGIN);
    // Inner corner of the bend, clear of the 150 mm centreline by more than the tube radius.
    place(check, Pipework.BOLT, Pose.at(143, 66, 0));
    check.verify();
    place(check, Pipework.BOLT, Pose.at(44, 120, 54));
    rejects(check, elbow.code());
  }

  @Test
  void taperedShellLeavesItsBoreAndCutawayClearButRejectsPiercingTheWall() {
    for (int sweep : new int[] {180, 360}) {
      var course =
          Stock.generated(
              "COURSE",
              "Shell course",
              "STEEL",
              1200,
              sweep == 180 ? 600 : 1200,
              1000,
              500,
              "shell-course",
              Map.of(
                  "bottomDiameterMm", 1200,
                  "topDiameterMm", 800,
                  "heightMm", 1000,
                  "wallThicknessMm", 40,
                  "sweepDegrees", sweep));
      var check = new HardwareClearance();
      place(check, course, Pose.ORIGIN);
      place(check, Pipework.BOLT, Pose.at(0, 500, -400));
      place(check, Pipework.BOLT, Pose.at(0, 500, -550));
      place(check, Pipework.BOLT, Pose.at(0, 1200, -400));
      if (sweep == 180) place(check, Pipework.BOLT, Pose.at(0, 500, 485));
      check.verify();
      place(check, Pipework.BOLT, Pose.at(0, 500, sweep == 180 ? -485 : 485));
      rejects(check, course.code());
    }
  }

  @Test
  void rotatedBoxBeamPermitsAnInternalVoidButRejectsPiercingTheWall() {
    var beam =
        Stock.generated(
            "BEAM",
            "Box",
            "STEEL",
            400,
            80,
            80,
            3,
            "steel-beam",
            Map.of(
                "section",
                "BOX",
                "lengthMm",
                400,
                "widthMm",
                80,
                "heightMm",
                80,
                "webThicknessMm",
                5,
                "flangeThicknessMm",
                5));
    var check = new HardwareClearance();
    place(check, beam, new Pose(100, 0, 0, 0, 0, 90));
    place(check, Pipework.BOLT, Pose.at(100, 200, 0));
    check.verify();
    place(check, Pipework.BOLT, Pose.at(135, 200, 0));
    rejects(check, beam.code());
  }

  @Test
  void passingThroughADrilledFlangeIsDistinctFromEnteringTheValveCasting() {
    var check = new HardwareClearance();
    place(check, Valves.BODY, Pose.ORIGIN);
    place(check, Pipework.BOLT, Pose.at(90, 23, 0));
    check.verify();
    // Same pitch circle as the inlet bolt but penetrating the wider central shell.
    place(check, Pipework.BOLT, Pose.at(90, 145, 0));
    rejects(check, Valves.BODY.code());
  }

  @Test
  void motorFeetAndWebReachOutsideTheCylindricalFrame() {
    var station = Layout.systems();
    Equipment.pump(station, Layout.SECONDARY, "TEST", Pose.ORIGIN);
    var motor =
        station.definitions().stream()
            .filter(item -> "electric-motor".equals(item.generator()))
            .findFirst()
            .orElseThrow();
    for (var pose : new Pose[] {Pose.at(150, 18, -120), new Pose(335, 24, 90, 0, 0, -90)}) {
      var check = new HardwareClearance();
      place(check, motor, Pose.ORIGIN);
      place(check, Pipework.BOLT, Pose.at(325, 18, -120));
      check.verify();
      place(check, Pipework.BOLT, pose);
      rejects(check, motor.code());
    }
  }

  @Test
  void widerGlandEndsBeforeTheHandle() {
    var check = new HardwareClearance();
    place(check, Valves.BODY, Pose.ORIGIN);
    place(check, Pipework.BOLT, new Pose(195, 115, 24, 0, 0, -90));
    check.verify();
    place(check, Pipework.BOLT, new Pose(176, 115, 24, 0, 0, -90));
    rejects(check, Valves.BODY.code());
  }

  @Test
  void reliefValveShoulderFlaresBetweenNeckAndChamber() {
    var station = Layout.systems();
    PressureManagement.install(station);
    var relief =
        station.definitions().stream()
            .filter(item -> "pressure-relief-valve".equals(item.generator()))
            .findFirst()
            .orElseThrow();
    var check = new HardwareClearance();
    place(check, relief, Pose.ORIGIN);
    place(check, Pipework.BOLT, new Pose(-90, 36, 60, 90, 0, 0));
    check.verify();
    place(check, Pipework.BOLT, new Pose(-90, 73, 60, 90, 0, 0));
    rejects(check, relief.code());
  }

  @Test
  void strayVerticalBoltEnteringConcreteRequiresAnAlignedAnchorPlate() {
    var slab =
        Stock.generated(
            "SLAB",
            "Footing",
            "CONCRETE",
            400,
            400,
            200,
            72,
            "concrete-slab",
            Map.of("lengthMm", 400, "widthMm", 400, "thicknessMm", 200));
    var check = new HardwareClearance();
    place(check, slab, Pose.ORIGIN);
    place(check, Pipework.BOLT, Pose.at(0, 220, 0));
    rejects(check, slab.code());
  }

  private static void clear(Stock body, Stock hardware, Pose pose) {
    var check = new HardwareClearance();
    place(check, body, Pose.ORIGIN);
    place(check, hardware, pose);
    check.verify();
  }

  private static void blocked(Stock body, Stock hardware, Pose pose) {
    assertThatIllegalArgumentException()
        .as("%s at %s", body.code(), pose)
        .isThrownBy(() -> clear(body, hardware, pose))
        .withMessage("Hardware clearance " + hardware.code() + " and " + body.code());
  }

  /** A screw driven towards +X. */
  private static Pose driven(double x, double y, double z) {
    return new Pose(x, y, z, 0, 0, 90);
  }

  @Test
  void rackScrewsFitTheRailHolesOfEveryUnitButNothingElse() {
    for (int unit = 0; unit < 42; unit++) {
      double y = FIRST_UNIT + (unit + 0.5) * UNIT;
      for (double z : new double[] {-232.5, 232.5}) {
        clear(RACK, SCREW, driven(-503, y, z));
        clear(RACK, SCREW, driven(-503, y + 1.7, z - 1.7));
        // Beside the 9.6 mm hole, and between the holes of two units.
        blocked(RACK, SCREW, driven(-503, y, z + 2));
        blocked(RACK, SCREW, driven(-503, y + 2, z));
        blocked(RACK, SCREW, driven(-503, y + UNIT / 2, z));
      }
    }
    // In line with the pattern, but below the first and above the last unit.
    blocked(RACK, SCREW, driven(-503, FIRST_UNIT - UNIT / 2, 232.5));
    blocked(RACK, SCREW, driven(-503, FIRST_UNIT + 42.5 * UNIT, 232.5));
    // Through the hole, but not along it.
    blocked(RACK, SCREW, new Pose(-492, FIRST_UNIT + UNIT / 2, 232.5, 90, 0, 0));
  }

  @Test
  void hardwareClearsTheOpenPartsOfARackButNotItsFrame() {
    for (int side : new int[] {-1, 1}) {
      clear(RACK, SCREW, Pose.at(side * 300, 700, side * 100));
      clear(RACK, SCREW, Pose.at(side * 700, 1000, 0));
      // Between post and rail, and beside the rack.
      clear(RACK, SCREW, Pose.at(side * 492, 1000, side * 246));
      clear(RACK, SCREW, Pose.at(0, 1000, side * 310));
      blocked(RACK, SCREW, Pose.at(side * 580, 1000, side * 280));
      blocked(RACK, SCREW, Pose.at(side * 492, 1000, side * 232.5));
      // Side braces at a third and two thirds of the height.
      clear(RACK, SCREW, Pose.at(0, 1000, side * 290));
      for (int third : new int[] {1, 2})
        blocked(RACK, SCREW, Pose.at(0, third * 2200 / 3.0, side * 290));
    }
    blocked(RACK, SCREW, Pose.at(0, 50, 0));
    blocked(RACK, SCREW, Pose.at(0, 2170, 0));
    clear(RACK, SCREW, Pose.at(0, 60, 0));
    clear(RACK, SCREW, Pose.at(0, 2154, 0));
  }

  @Test
  void rackScrewsPassTheOpenEarSlotsOfAChassis() {
    var chassis =
        Stock.generated(
            "SERVER",
            "Server",
            "SS316L",
            780,
            482,
            86,
            22,
            "server-chassis",
            Map.ofEntries(
                Map.entry("widthMm", 482),
                Map.entry("bodyWidthMm", 440),
                Map.entry("heightMm", 86),
                Map.entry("depthMm", 750),
                Map.entry("bezelDepthMm", 30),
                Map.entry("earThicknessMm", 3),
                Map.entry("slotSpacingMm", 465),
                Map.entry("slotHeightMm", 7),
                Map.entry("slotOffsetMm", 22.225),
                Map.entry("bayColumnCount", 4),
                Map.entry("bayRowCount", 3)));
    for (int side : new int[] {-1, 1}) {
      clear(chassis, SCREW, driven(-3, 22.225, side * 232.5));
      // The slot is open outwards.
      clear(chassis, SCREW, driven(-3, 22.225, side * 239));
      blocked(chassis, SCREW, driven(-3, 23.5, side * 232.5));
      blocked(chassis, SCREW, driven(-3, 22.225, side * 230));
      blocked(chassis, SCREW, driven(-2, 22.225, side * 232.5));
      blocked(chassis, SCREW, Pose.at(-1, 30, side * 232.5));
      // Beside the body behind the ears, inside it and in front of it.
      clear(chassis, SCREW, Pose.at(300, 60, side * 226));
      blocked(chassis, SCREW, Pose.at(300, 60, side * 218));
      blocked(chassis, SCREW, Pose.at(-25, 60, side * 100));
      clear(chassis, SCREW, Pose.at(-36, 60, side * 100));
    }

    // The same screw holds the chassis in the seventh unit of a rack.
    var check = new HardwareClearance();
    double bottom = FIRST_UNIT + 6 * UNIT;
    place(check, RACK, Pose.ORIGIN);
    place(check, chassis, Pose.at(-500, bottom, 0));
    for (int side : new int[] {-1, 1})
      place(check, SCREW, driven(-503, bottom + 22.225, side * 232.5));
    check.verify();
  }

  @Test
  void hardwareMayStandInACableTrayAboveItsRungs() {
    var tray =
        Stock.generated(
            "TRAY",
            "Cable tray",
            "ZINC",
            3000,
            300,
            60,
            9,
            "cable-tray",
            Map.of(
                "widthMm", 300,
                "heightMm", 60,
                "lengthMm", 3000,
                "thicknessMm", 3,
                "rungWidthMm", 30,
                "rungHeightMm", 15,
                "rungCount", 10));
    clear(tray, SCREW, Pose.at(1500, 35, 100));
    clear(tray, SCREW, Pose.at(-6, 20, 0));
    clear(tray, SCREW, Pose.at(1500, 20, 156));
    blocked(tray, SCREW, Pose.at(1500, 34, 100));
    blocked(tray, SCREW, Pose.at(1500, 35, 143));
    blocked(tray, SCREW, Pose.at(1500, 35, -143));
  }

  @Test
  void onlyTheBoreOfARotorAdmitsAShaft() {
    var fan =
        Stock.generated(
            "FAN",
            "Fan rotor",
            "PUMP",
            900,
            900,
            150,
            14,
            "fan-rotor",
            Map.of(
                "outerDiameterMm", 900,
                "hubDiameterMm", 220,
                "boreDiameterMm", 16,
                "heightMm", 150,
                "ringThicknessMm", 12,
                "bladePitchDegrees", 25,
                "bladeCount", 7));
    var shaft =
        Stock.generated(
            "SHAFT",
            "Threaded shaft",
            "ZINC",
            16,
            16,
            400,
            0.6,
            "threaded-rod",
            Map.of("threadDiameterMm", 16, "lengthMm", 400, "pitchMm", 2));
    clear(fan, shaft, Pose.at(0, -100, 0));
    clear(fan, shaft, Pose.at(0, 150, 300));
    blocked(fan, shaft, Pose.at(1, -100, 0));
    blocked(fan, shaft, Pose.at(0, -100, 300));
  }
}
