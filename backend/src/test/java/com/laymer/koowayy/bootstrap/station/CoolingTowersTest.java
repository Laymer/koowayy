package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class CoolingTowersTest {
  @Test
  void buildsTheExpectedInventory() {
    var s = new Station();
    NuclearLayout.roots(s);
    CoolingTowers.install(s);
    assertThat(s.parts()).hasSize(856);
    for (String code : java.util.List.of("CT-601", "CT-602")) {
      var bands = s.parts().stream().filter(p -> p.code().startsWith(code + "-LIFT-")).toList();
      assertThat(bands).hasSize(28);
      for (int i = 1; i < bands.size(); i++)
        assertThat(bands.get(i).item().parameters().get("bottomDiameterMm"))
            .isEqualTo(bands.get(i - 1).item().parameters().get("topDiameterMm"));
      assertThat(bands.get(20).item().length()).isLessThan(bands.get(27).item().length());
    }
  }
}
