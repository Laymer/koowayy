package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ContainmentTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    Containment.install(s);
    assertThat(s.parts()).hasSize(81);
    assertThat(s.parts())
        .filteredOn(p -> p.parent().equals("CTN-102"))
        .hasSize(17)
        .allSatisfy(p -> assertThat(p.item().parameters()).containsEntry("sweepDegrees", 180));
  }
}
