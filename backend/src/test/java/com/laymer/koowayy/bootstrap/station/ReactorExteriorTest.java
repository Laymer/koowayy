package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ReactorExteriorTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    ReactorExterior.install(s);
    assertThat(s.parts()).hasSize(183);
    assertThat(s.parts()).filteredOn(p -> p.code().endsWith("-BOLT")).hasSize(64);
  }
}
