package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class CondensationTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    Condensation.install(s);
    assertThat(s.parts()).hasSize(4524);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("CONDENSER")).hasSize(2);
  }
}
