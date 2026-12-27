package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NuclearServicesTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    NuclearServices.install(s);
    assertThat(s.parts()).hasSize(491);
    assertThat(s.parts())
        .filteredOn(p -> p.item().equals(Equipment.impeller()))
        .singleElement()
        .extracting(Station.Part::code)
        .isEqualTo("NMA-1001-IMPELLER");
    assertThat(s.parts())
        .filteredOn(p -> "pressure-gauge".equals(p.item().generator()))
        .hasSize(18);
  }
}
