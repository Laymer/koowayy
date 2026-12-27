package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NuclearStructuresTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    NuclearStructures.install(s);
    assertThat(s.parts()).hasSize(2364);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("TERMINAL")).hasSize(4);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("STAIRCASE")).hasSize(2);
  }
}
