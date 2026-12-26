package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.HashSet;
import org.junit.jupiter.api.Test;

class StressStationTest {
  @Test
  void rowsShareTheCatalogueAndFillDistinctBays() {
    var first = StressStation.row(0);
    var centres = new HashSet<Pose>();
    int total = 0;
    for (int i = 0; i < StressStation.ROWS; i++) {
      var row = StressStation.row(i);
      if (i == 0) {
        assertThat(row.assemblies()).isEqualTo(first.assemblies());
        assertThat(row.parts()).isEqualTo(first.parts());
      }
      assertThat(row.definitions()).isEqualTo(first.definitions());
      var root = row.assemblies().getFirst();
      var bayFor = new HashMap<String, String>();
      for (var a : row.assemblies()) {
        if (a.type().equals("TEST_BAY")) {
          assertThat(a.parent()).isEqualTo(root.code());
          assertThat(centres.add(Pose.at(a.pose().x(), 0, root.pose().z()))).isTrue();
          bayFor.put(a.code(), a.code());
        } else if (a.parent() != null) {
          bayFor.put(a.code(), bayFor.get(a.parent()));
        }
      }
      var counts = new HashMap<String, Integer>();
      for (var part : row.parts()) counts.merge(bayFor.get(part.parent()), 1, Integer::sum);
      assertThat(counts).hasSize(25).doesNotContainKey(null);
      assertThat(counts.values()).containsOnly(400);
      total += row.parts().size();
    }
    assertThat(centres).hasSize(250);
    assertThat(total).isEqualTo(100_000);
  }
}
