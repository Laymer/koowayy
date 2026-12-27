package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SteamEquipmentTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    SteamEquipment.install(s);
    assertThat(s.parts()).hasSize(254);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("PIPE_GROUP")).hasSize(4);
    assertThat(s.parts()).filteredOn(p -> p.code().endsWith("-HEAD")).hasSize(2);
  }
}
