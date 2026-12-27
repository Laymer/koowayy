package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

class NuclearStationTest {
  @Test
  void tenConnectedSystemsHaveAReproducibleInventory() {
    var s = NuclearStation.generate();
    var report = StationInventory.inspect(s);
    assertThat(report).isEqualTo(StationInventory.inspect(NuclearStation.generate()));
    assertThat(report.instances()).isEqualTo(18028);
    assertThat(report.assemblies()).isEqualTo(1107);
    assertThat(report.definitions()).isEqualTo(228);
    assertThat(report.bySystem())
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(
                "NPP-100",
                81,
                "NPP-200",
                183,
                "NPP-300",
                254,
                "NPP-400",
                271,
                "NPP-500",
                4524,
                "NPP-600",
                856,
                "NPP-700",
                9004,
                "NPP-800",
                84,
                "NPP-900",
                2364,
                "NPP-1000",
                407));
    assertThat(report.sha256())
        .isEqualTo("0b85efb3f9c45886c131f37fe6f7ae355f07a6ffd47ae8bba594d0708313ecd1");
    assertThat(s.parts()).extracting(Station.Part::uuid).doesNotHaveDuplicates();
  }
}
