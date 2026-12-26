package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PumpCircuitTest {
  private final Station station = Layout.systems();

  @Test
  void fourTrainsMeetTheSecondaryHeaderBranches() {
    PumpCircuit.install(station);
    assertThat(station.assemblies()).filteredOn(a -> a.type().equals("PUMP_TRAIN")).hasSize(4);
    assertThat(station.assemblies()).filteredOn(a -> a.type().equals("CHECK_VALVE")).hasSize(4);
    assertThat(station.assemblies()).filteredOn(a -> a.type().equals("VALVE_GROUP")).hasSize(8);
    assertThat(station.parts()).filteredOn(p -> p.item().equals(Equipment.impeller())).hasSize(4);
    for (int i = 0; i < 4; i++) {
      String train = Layout.tag("P", 301 + i);
      assertThat(placement(train)).isEqualTo(at(Layout.PUMPS.get(i), 0, Layout.PUMP_Z));
      assertThat(teeEnd(train + "-SUCTION-ISOLATION", 1))
          .isEqualTo(at(-1100, 440, Layout.SECONDARY_RETURN_Z + 105));
      assertThat(teeEnd(train + "-DISCHARGE-ISOLATION", 2))
          .isEqualTo(at(0, 2000, Layout.SECONDARY_SUPPLY_Z + 105));
    }
  }

  // Local valve +Y runs towards world -Z. Measure through the last bare spool.
  private Pose teeEnd(String code, int last) {
    Pose start = placement(code);
    assertThat(start.rx()).isEqualTo(-90);
    assertThat(Math.abs(start.rz())).isZero();
    var spool = part(code + "-OUT-S" + last);
    double length = placement(code + "-OUT").y() + spool.pose().y() + spool.item().height();
    return at(start.x(), start.y(), Layout.PUMP_Z + start.z() - length);
  }

  @Test
  void sealingFacesAllowForGasketsAndCheckValveFlanges() {
    PumpCircuit.install(station);
    String suction = "P-301-SUCTION";
    String discharge = "P-301-DISCHARGE";
    String check = discharge + "-CHECK";
    assertThat(placement(suction + "-PORT")).isEqualTo(new Pose(-140, 440, 0, 0, 0, 90));
    assertThat(placement(suction + "-LINK")).isEqualTo(at(-142, 440, 0));
    assertThat(placement(discharge + "-PORT")).isEqualTo(at(0, 720, 0));
    assertThat(placement(discharge + "-LOWER")).isEqualTo(at(0, 722, 0));
    var lower = part(discharge + "-LOWER-S1");
    double lowerEnd =
        placement(discharge + "-LOWER").y() + lower.pose().y() + lower.item().height();
    assertThat(lowerEnd + 20).isEqualTo(placement(check).y() + placement(check + "-IN").y());
    assertThat(placement(discharge + "-UPPER").y())
        .isEqualTo(placement(check).y() + placement(check + "-OUT").y() + 2 + 20);
    assertThat(part(check + "-COVER").pose().x()).isEqualTo(placement(check + "-LID").x() + 2);
    assertThat(station.parts()).filteredOn(p -> p.parent().equals(check + "-LID")).hasSize(33);
  }

  private Pose placement(String code) {
    return station.assemblies().stream()
        .filter(a -> a.code().equals(code))
        .findFirst()
        .orElseThrow()
        .pose();
  }

  private Station.Part part(String code) {
    return station.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }
}
