package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.laymer.koowayy.geometry.DefinitionValidator;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class CircuitStationTest {
  @Test
  void buildsConnectedSystemsWithSharedCatalogueEntries() {
    var s = CircuitStation.generate();
    var mapper = JsonMapper.builder().build();
    var categories = new HashMap<String, Ratings>();
    assertThat(s.assemblies())
        .extracting(Station.Assembly::code)
        .contains("HX-201", "HX-202", "HX-203", "P-301", "P-302", "P-303", "P-304");
    for (var item : s.definitions()) {
      if (item.modelId() == null) {
        try {
          DefinitionValidator.validateParameters(
              item.generator(), item.version(), mapper.valueToTree(item.parameters()));
        } catch (IllegalArgumentException ex) {
          throw new AssertionError("Invalid generated stock " + item.code(), ex);
        }
      }
      var rating = Ratings.of(item);
      assertThat(rating.properties()).containsKey(rating.property());
      var previous = categories.putIfAbsent(rating.category(), rating);
      if (previous != null) {
        assertThat(previous.metadata()).isEqualTo(rating.metadata());
        assertThat(previous.schema()).isEqualTo(rating.schema());
      }
    }
    assertThat(s.parts().stream().filter(p -> p.item().modelId() != null)).hasSize(4);
    assertThat(s.parts().stream().map(Station.Part::uuid)).doesNotHaveDuplicates();
    assertThat(s.parts()).isEqualTo(CircuitStation.generate().parts());
    System.out.printf(
        "Station circuits: %d assemblies, %d parts, %d definitions%n",
        s.assemblies().size(), s.parts().size(), s.definitions().size());
  }

  @Test
  void valveRunReachesEachEndpointWithAccessibleStems() {
    for (var end :
        List.of(
            Pose.at(1000, 0, 0),
            Pose.at(-1000, 0, 0),
            Pose.at(0, 0, 1000),
            Pose.at(0, 0, -1000),
            Pose.at(0, 1000, 0),
            Pose.at(0, -1000, 0))) {
      var s = Layout.systems();
      Valves.inline(s, Layout.SECONDARY, "TEST", Pose.ORIGIN, end, "RETURN", 1);
      Pose placement =
          s.assemblies().stream()
              .filter(a -> a.code().equals("TEST"))
              .findFirst()
              .orElseThrow()
              .pose();
      double a = Math.toRadians(placement.rx()),
          b = Math.toRadians(placement.ry()),
          c = Math.toRadians(placement.rz());
      double ca = Math.cos(a),
          sa = Math.sin(a),
          cb = Math.cos(b),
          sb = Math.sin(b),
          cc = Math.cos(c),
          sc = Math.sin(c);
      assertThat(-cb * sc * 1000).isCloseTo(end.x(), within(1e-8));
      assertThat((ca * cc - sa * sb * sc) * 1000).isCloseTo(end.y(), within(1e-8));
      assertThat((sa * cc + ca * sb * sc) * 1000).isCloseTo(end.z(), within(1e-8));
      if (end.y() == 0) assertThat(ca * sc + sa * sb * cc).isCloseTo(1.0, within(1e-9));
      assertThat(s.parts().stream().filter(p -> p.item().generator().equals("hex-bolt")))
          .hasSize(16);
    }
  }
}
