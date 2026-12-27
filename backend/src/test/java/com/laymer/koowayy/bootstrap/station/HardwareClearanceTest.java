package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.laymer.koowayy.scene.SceneMath;
import java.util.Map;
import org.junit.jupiter.api.Test;

class HardwareClearanceTest {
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
}
