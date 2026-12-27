package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class CoolingWaterTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    CoolingWater.install(s);
    assertThat(s.parts()).hasSize(9004);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("PUMP_TRAIN")).hasSize(16);
    assertThat(s.parts()).filteredOn(p -> p.item().equals(Equipment.impeller())).hasSize(16);
  }
}
