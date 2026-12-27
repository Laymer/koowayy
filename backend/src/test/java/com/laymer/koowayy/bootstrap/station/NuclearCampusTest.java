package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class NuclearCampusTest {
  @Test
  void tenUnitsFeedTwoCollectionBuses() {
    var campus = NuclearCampus.generate();

    var inventory = StationInventory.inspect(campus);
    assertThat(inventory.assemblies()).isEqualTo(11113);
    assertThat(inventory.definitions()).isEqualTo(246);
    assertThat(inventory.bySystem())
        .hasSize(11)
        .containsEntry("GRID", 1244)
        .containsEntry("UNIT-10", 18028);
    assertThat(inventory.sha256())
        .isEqualTo("be190861eb86ca7754e9fe29b3bf2288d0adff82b16dab0ed37869b6e4694825");
    assertThat(inventory.instances()).isEqualTo(181524);
  }
}
