package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TurbineTrainTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    TurbineTrain.install(s);
    assertThat(s.parts()).hasSize(271);
    assertThat(s.assemblies()).filteredOn(a -> a.type().equals("TURBINE")).hasSize(4);
    assertThat(s.parts()).filteredOn(p -> p.parent().equals("GE-401")).hasSizeGreaterThan(30);
  }
}
