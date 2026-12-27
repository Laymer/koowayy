package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.SeedIds.id;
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
      assertThat(root.code()).isEqualTo(Layout.tag("ROW", i + 1));
      assertThat(root.pose()).isEqualTo(Pose.at(0, 0, (i - 4.5) * 3600));
      int bay = 0;
      var bayFor = new HashMap<String, String>();
      for (var a : row.assemblies()) {
        if (a.type().equals("TEST_BAY")) {
          assertThat(a.parent()).isEqualTo(root.code());
          assertThat(a.pose()).isEqualTo(Pose.at((bay++ - 12) * 3600, 0, 0));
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

  @Test
  void millionFixtureUsesDistinctTileAndBayOriginsWithStablePartIdentities() {
    var catalogue = StressStation.row(0).definitions();
    var centres = new HashSet<Pose>();
    int total = 0;
    for (int i = 0; i < StressStation.TILES; i++) {
      var tile = StressStation.tile(i);
      var root = tile.assemblies().getFirst();
      String tag = Layout.tag("TILE", i + 1);
      assertThat(root.parent()).isNull();
      assertThat(root.code()).isEqualTo(tag);
      assertThat(tile.assemblyId(root.code())).isEqualTo(id("assembly", "KDH-001/" + tag));
      assertThat(root.pose()).isEqualTo(Pose.at(i % 10 * 20000 - 90000, 0, i / 10 * 20000 - 90000));
      assertThat(tile.definitions()).isEqualTo(catalogue);
      int index = 0;
      for (var bay : tile.assemblies()) {
        if (!"TEST_BAY".equals(bay.type())) continue;
        assertThat(bay.parent()).isEqualTo(tag);
        assertThat(bay.code()).isEqualTo(Layout.tag(tag + "-BAY", index + 1));
        assertThat(bay.pose())
            .isEqualTo(Pose.at(index % 5 * 3600 - 7200, 0, index / 5 * 3600 - 7200));
        centres.add(Pose.at(root.pose().x() + bay.pose().x(), 0, root.pose().z() + bay.pose().z()));
        index++;
      }
      assertThat(index).isEqualTo(25);
      var parts = tile.parts();
      assertThat(parts).hasSize(10_000);
      assertThat(parts.stream().allMatch(p -> p.code().startsWith(tag + "-"))).isTrue();
      assertThat(parts.stream().map(Station.Part::uuid).distinct().count()).isEqualTo(10_000);
      assertThat(parts.stream().filter(p -> p.item().equals(Pipework.WASHER)).count())
          .isEqualTo(4000);
      if (i == 0) {
        var repeated = StressStation.tile(0);
        assertThat(repeated.parts()).isEqualTo(parts);
        assertThat(repeated.assemblies()).isEqualTo(tile.assemblies());
      }
      total += parts.size();
    }
    assertThat(centres).hasSize(2500);
    assertThat(total).isEqualTo(1_000_000);
  }
}
