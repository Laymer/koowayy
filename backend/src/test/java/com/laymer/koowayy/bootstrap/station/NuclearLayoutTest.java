package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NuclearLayoutTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);

    assertThat(s.parts()).hasSize(0);
    assertThat(s.assemblies())
        .hasSize(10)
        .extracting(Station.Assembly::code)
        .doesNotHaveDuplicates();
    var shell = NuclearLayout.course("DOME", "Dome", "CONCRETE", 4000, 3000, 400, 200, 180);
    assertThat(shell.width()).isEqualTo(2000);
    assertThat(NuclearLayout.course("RING", "Ring", "STEEL", 4000, 4000, 400, 200, 360).width())
        .isEqualTo(4000);
    assertThat(Ratings.of(shell).category()).isEqualTo("PLANT_EQUIPMENT");
    assertThat(NuclearLayout.slab(150, 200, 300).weight()).isPositive();
    assertThat(NuclearLayout.box("BOX", "Panel", "STEEL", 75, 90, 150).height()).isEqualTo(90);
    assertThat(NuclearLayout.cover("LID", "Lid", "IRON", 350, 50).length()).isEqualTo(350);
  }
}
