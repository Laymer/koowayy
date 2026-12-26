package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.Pose.at;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class MaintenanceTest {
  private final Station station = Layout.systems();

  @BeforeEach
  void install() {
    Maintenance.install(station);
  }

  @Test
  void benchSupportsTheImpellerAndAllEightJointBoltTips() {
    assertThat(assembly("MA-701").pose()).isEqualTo(at(-12000, 0, 8100));
    var bench = part("MA-701-SHELF-900");
    double top = bench.pose().y() + bench.item().height() / 2;
    var spare = part("MA-701-IMPELLER");
    assertThat(spare.item()).isEqualTo(Equipment.impeller());
    assertThat(spare.pose()).isEqualTo(at(-300, top, 0));
    var joint = assembly("J-101");
    assertThat(joint.parent()).isEqualTo(spare.parent());
    assertThat(joint.pose().x()).isEqualTo(300);
    assertThat(station.parts()).filteredOn(p -> p.parent().equals("J-101")).hasSize(35);
    var bolts =
        station.parts().stream()
            .filter(p -> p.parent().equals("J-101") && p.item().equals(Pipework.BOLT))
            .toList();
    assertThat(bolts).hasSize(8);
    for (var bolt : bolts) {
      var length = (Number) bolt.item().parameters().get("lengthMm");
      assertThat(joint.pose().y() + bolt.pose().y() - length.doubleValue()).isEqualTo(top);
    }
  }

  @Test
  void cappedValvesRestOnPadsWithSpaceBelowTheBolts() {
    for (String stand : new String[] {"MA-702", "MA-703"}) {
      String valve = stand + "-VALVE";
      var pad = part(stand + "-PAD");
      double top = pad.pose().y() + pad.item().height() / 2;
      var lower = part(valve + "-LOWER");
      double inlet = assembly(valve).pose().y();
      assertThat(inlet + lower.pose().y() - lower.item().height()).isEqualTo(top);
      assertThat(inlet + assembly(valve + "-IN").pose().y() - 45)
          .isGreaterThan(top - pad.item().height());
      assertThat(part(valve + "-BODY").item()).isEqualTo(Valves.BODY);
      assertThat(part(valve + "-UPPER").pose().y()).isEqualTo(Valves.BODY.height() + 2);
      for (String end : new String[] {"-IN", "-OUT"}) {
        assertThat(station.parts()).filteredOn(p -> p.parent().equals(valve + end)).hasSize(33);
      }
    }
  }

  @Test
  void everyRackKitCanFastenOnePairOfSpareFlanges() {
    for (String rack : new String[] {"MA-704", "MA-705"}) {
      assertThat(station.parts())
          .filteredOn(p -> p.parent().equals(rack) && p.item().equals(Pipework.FLANGE))
          .hasSize(4);
      for (String suffix : new String[] {"-KIT-A", "-KIT-B"}) {
        var items =
            station.parts().stream()
                .filter(p -> p.parent().equals(rack + suffix))
                .map(Station.Part::item)
                .toList();
        assertThat(items).filteredOn(Pipework.BOLT::equals).hasSize(8);
        assertThat(items).filteredOn(Pipework.NUT::equals).hasSize(8);
        assertThat(items).filteredOn(Pipework.WASHER::equals).hasSize(16);
        assertThat(items).filteredOn(Pipework.GASKET::equals).hasSize(1);
      }
    }
  }

  private Station.Assembly assembly(String code) {
    return station.assemblies().stream()
        .filter(a -> a.code().equals(code))
        .findFirst()
        .orElseThrow();
  }

  private Station.Part part(String code) {
    return station.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }
}
