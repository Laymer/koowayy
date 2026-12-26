package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PipeworkTest {
  private final Station station = new Station();

  PipeworkTest() {
    station.assembly(null, "SYS-100", "Primary", "SYSTEM", Pose.ORIGIN);
  }

  @ParameterizedTest
  @CsvSource({"1,0,0", "-1,0,0", "0,1,0", "0,-1,0", "0,0,1", "0,0,-1"})
  void routeFitsTheTwoFacesAndOneJoint(int x, int y, int z) {
    var start = Pose.at(8, 12, 21);
    var end = Pose.at(8 + 2000 * x, 12 + 2000 * y, 21 + 2000 * z);
    Pipework.run(station, "SYS-100", "H", "SUPPLY", start, end, 2, true, true, 0);
    assertThat(station.assemblies().get(1).pose()).isEqualTo(start);
    assertThat(station.parts()).hasSize(39);
    assertThat(part("H-S1").item().height()).isEqualTo(959);
    assertThat(part("H-S1").item()).isEqualTo(part("H-S2").item());
    checkAxis(part("H-START").pose(), x, y, z, 0, -1);
    checkAxis(part("H-S1").pose(), x, y, z, 20, 1);
    checkAxis(station.assemblies().get(2).pose(), x, y, z, 999, 1);
    checkAxis(part("H-S2").pose(), x, y, z, 1021, 1);
    checkAxis(part("H-END").pose(), x, y, z, 2000, 1);
  }

  private static void checkAxis(Pose pose, int x, int y, int z, double at, int direction) {
    assertThat(pose.x()).isCloseTo(x * at, within(1e-10));
    assertThat(pose.y()).isCloseTo(y * at, within(1e-10));
    assertThat(pose.z()).isCloseTo(z * at, within(1e-10));
    // Image of the local +Y vector under Rx * Rz.
    double rx = Math.toRadians(pose.rx());
    double rz = Math.toRadians(pose.rz());
    assertThat(pose.ry()).isZero();
    assertThat(-Math.sin(rz)).isCloseTo((double) direction * x, within(1e-10));
    assertThat(Math.cos(rx) * Math.cos(rz)).isCloseTo((double) direction * y, within(1e-10));
    assertThat(Math.sin(rx) * Math.cos(rz)).isCloseTo((double) direction * z, within(1e-10));
  }

  @Test
  void fastenersFollowBothFlangesAndSeatAgainstTheWashers() {
    Pipework.joint(station, "SYS-100", "J", Pose.ORIGIN);
    assertThat(station.parts()).hasSize(35);
    assertThat(part("J-F1").pose()).isEqualTo(Pose.ORIGIN);
    assertThat(part("J-F2").pose()).isEqualTo(new Pose(0, 2, 0, 180, 0, 0));
    assertThat(part("J-G").item().height()).isEqualTo(2);
    for (int i = 1; i <= 8; i++) {
      double angle = Math.toRadians((i - 1) * 45);
      for (String prefix : new String[] {"B", "WU", "WL", "N"}) {
        var pose = part("J-" + prefix + i).pose();
        assertThat(pose.x()).isCloseTo(90 * Math.cos(angle), within(1e-10));
        assertThat(pose.z()).isCloseTo(-90 * Math.sin(angle), within(1e-10));
      }
      assertThat(part("J-B" + i).pose().y()).isEqualTo(25);
      assertThat(part("J-WU" + i).pose().y()).isEqualTo(22);
      assertThat(part("J-WL" + i).pose().y()).isEqualTo(-23);
      assertThat(part("J-N" + i).pose().y()).isEqualTo(-36);
    }
  }

  @Test
  void equipmentConnectionDoesNotDuplicateExistingFlanges() {
    Pipework.hardware(station, "SYS-100", "V", Pose.ORIGIN, 20, 22);
    assertThat(station.parts()).hasSize(33);
    assertThat(part("V-B1").pose().y()).isEqualTo(27);
    assertThat(part("V-WU1").pose().y()).isEqualTo(24);
    assertThat(part("V-WL1").pose().y()).isEqualTo(-23);
  }

  @Test
  void saddlesClearJointsAndLimitUnsupportedSpans() {
    Pipework.run(
        station,
        "SYS-100",
        "R",
        "RETURN",
        Pose.ORIGIN,
        Pose.at(0, 0, -10000),
        2,
        false,
        false,
        200);
    var supports =
        station.parts().stream().filter(p -> p.item().generator().equals("pipe-support")).toList();
    assertThat(supports).hasSize(6);
    double previous = 0;
    for (var support : supports) {
      var pose = support.pose();
      assertThat(pose.ry()).isEqualTo(90);
      assertThat(pose.y()).isEqualTo(-200);
      double at = -pose.z();
      assertThat(at - previous).isBetween(200.0, 2500.0);
      assertThat(Math.abs(at - 5000)).isGreaterThan(145);
      previous = at;
    }
    assertThat(10000 - previous).isBetween(100.0, 1250.0);
    assertThat(part("R-S1").item().height()).isEqualTo(4979);
  }

  @Test
  void rejectsUnbuildableRunsAndIncorrectGripBeforeWriting() {
    for (var end :
        new Pose[] {Pose.ORIGIN, Pose.at(500, 500, 0), Pose.at(10, 0, 0), Pose.at(0, 500, 0)}) {
      assertThatIllegalArgumentException()
          .isThrownBy(() ->
              Pipework.run(
                  station, "SYS-100", "R", "RETURN", Pose.ORIGIN, end, 1, false, false, 200));
    }
    for (int plate : new int[] {8, 23}) {
      assertThatIllegalArgumentException()
          .isThrownBy(() -> Pipework.hardware(station, "SYS-100", "V", Pose.ORIGIN, plate, plate));
    }
    assertThat(station.assemblies()).hasSize(1);
    assertThat(station.parts()).isEmpty();
  }

  private Station.Part part(String code) {
    return station.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }
}
