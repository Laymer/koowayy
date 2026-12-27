package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.laymer.koowayy.geometry.DefinitionValidator;
import com.laymer.koowayy.scene.SceneMath;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class HarborCityTest {
  private final Station city = HarborCity.generate();
  private final JsonMapper json = JsonMapper.builder().build();
  private final JsonNode grid = json.valueToTree(city.properties("INTAKE").get("cityGrid"));
  private final Map<String, Station.Assembly> places =
      city.assemblies().stream()
          .collect(Collectors.toMap(Station.Assembly::code, Function.identity()));

  @Test
  void scopesTheCityAndReusesApprovedGeometryWithoutDuplicatingTheImpeller() {
    assertThat(city.plantId()).isEqualTo(UUID.fromString("17de1166-04e8-39e5-9b45-5b02aa9dbf82"));
    assertThat(places).hasSize(905);
    assertThat(city.parts()).hasSize(75973);
    assertThat(city.definitions()).hasSize(216);
    for (var item : city.definitions()) {
      assertThat(item.modelId()).isNull();
      DefinitionValidator.validateParameters(
          item.generator(), item.version(), json.valueToTree(item.parameters()));
    }
    var shared =
        city.definitions().stream().filter(item -> !item.code().startsWith("HC-")).toList();
    assertThat(shared)
        .extracting(Stock::code)
        .containsExactlyInAnyOrder(
            "EQ-PLATE-740X740X40-600X600", "EQ-ANCHOR-M16-120", "EQ-WASHER-17");
    var ids = new HashSet<UUID>();
    for (var part : city.parts()) ids.add(part.uuid());
    assertThat(ids).hasSize(75973);
    assertThat(part("D09-B5-T1-SPIRE").uuid())
        .isEqualTo(UUID.fromString("902ddfe5-e4a6-3503-be28-01a2b385c696"));
    assertThat(part("D09-SUB-MOUNT-4-BOLT").uuid())
        .isEqualTo(UUID.fromString("d7c86100-5bdc-39a8-89c7-30e604bf21b3"));
  }

  @Test
  void followsEighteenOrderedFeedersFromTheIntakeToTheirDistrictTransformers() {
    var roots =
        city.assemblies().stream()
            .filter(a -> a.parent() == null)
            .map(Station.Assembly::code)
            .toList();
    assertThat(roots)
        .hasSize(19)
        .startsWith("INTAKE", "D01")
        .endsWith("D18")
        .containsExactlyInAnyOrderElementsOf(HarborCity.ROOTS);
    assertThat(grid.path("plantId").asString())
        .isEqualTo(new Station(Station.NUCLEAR).plantId().toString());
    assertThat(grid.path("unitCount").asInt()).isEqualTo(10);
    assertThat(grid.path("netPowerPerUnitGw").asDouble()).isEqualTo(2);
    var paths = grid.get("paths");
    assertThat(paths.size()).isEqualTo(18);
    int demand = 0, buildings = 0;
    var sectors = new HashSet<>();
    for (int i = 1; i < roots.size(); i++) {
      var district = roots.get(i);
      var properties = city.properties(district);
      assertThat(properties.get("feeder")).isEqualTo(i);
      sectors.add(properties.get("sector"));
      demand += (int) properties.get("demandMw");
      buildings += (int) properties.get("buildings");
      var path = paths.get(i - 1);
      assertThat(path.get(0)).isEqualTo(paths.get(0).get(0));
      JsonNode prior = null;
      for (var point : path) {
        assertThat(point).isNotEqualTo(prior);
        assertThat(point.size()).isEqualTo(3);
        assertThat(point.get(0).asDouble()).isBetween(-900., 900.);
        assertThat(point.get(1).asDouble()).isBetween(0., 15.);
        assertThat(point.get(2).asDouble()).isBetween(-560., 560.);
        prior = point;
      }
      var origin = places.get(district).pose();
      var substation = places.get(district + "-SUB").pose();
      var end = path.get(path.size() - 1);
      assertThat(end.get(0).asDouble()).isEqualTo((origin.x() + substation.x()) / 1000);
      assertThat(end.get(2).asDouble()).isEqualTo((origin.z() + substation.z()) / 1000);
    }
    assertThat(demand).isEqualTo(5708);
    assertThat(buildings).isEqualTo(620);
    assertThat(sectors)
        .containsExactlyInAnyOrder(
            "health",
            "industry",
            "residential",
            "commercial",
            "civic",
            "utilities",
            "leisure",
            "education",
            "transport");
  }

  @Test
  void previewContainsEveryBuildingAtItsWorldPositionAndHighestRoofFeature() {
    var walls =
        Map.of("CAMPUS", "-MAIN", "TOWER", "-F1", "RESIDENCE", "-HOUSE", "WORKSHOP", "-SHED");
    var roof = new HashMap<String, Double>();
    var footprints = new HashMap<String, Stock>();
    for (var part : city.parts()) {
      var building = places.get(part.parent());
      var tag = walls.get(building.type());
      if (tag == null) continue;
      if (part.code().equals(building.code() + tag)) footprints.put(building.code(), part.item());
      roof.merge(building.code(), part.pose().y() + part.item().height(), Math::max);
    }
    var skyline = grid.get("skyline");
    assertThat(skyline.size()).isEqualTo(620);
    int index = 0;
    for (var building : city.assemblies()) {
      if (!walls.containsKey(building.type())) continue;
      var block = places.get(building.parent());
      var district = places.get(block.parent()).pose();
      var entry = skyline.get(index++);
      assertThat(entry.size()).isEqualTo(5);
      assertThat(entry.get(0).asDouble())
          .isEqualTo((district.x() + block.pose().x() + building.pose().x()) / 1000);
      assertThat(entry.get(1).asDouble())
          .isEqualTo((district.z() + block.pose().z() + building.pose().z()) / 1000);
      assertThat(entry.get(2).asDouble())
          .isCloseTo((building.pose().y() + roof.get(building.code())) / 1000, within(.001));
      var wall = footprints.get(building.code());
      assertThat(entry.get(3).asDouble()).isEqualTo(wall.length() / 1000);
      assertThat(entry.get(4).asDouble()).isEqualTo(wall.width() / 1000);
    }
    assertThat(index).isEqualTo(skyline.size());
  }

  @Test
  void representsTheCentralSpireInTheOverviewAndKeepsLightsNearTheirWindows() {

    assertThat(grid.get("windows").size()).isBetween(1, 300);
    var spire = part("D09-B5-T1-SPIRE");
    assertThat(spire.item().code()).isEqualTo("HC-L2-CROWN-SPIRE");
    assertThat(places.get(spire.parent()).parent()).isEqualTo("D09-B5");
    assertThat(places.get("D09-B5").parent()).isEqualTo("D09");
    var tower = places.get(spire.parent());
    var district = places.get("D09").pose();
    double x = (district.x() + tower.pose().x()) / 1000;
    double z = (district.z() + tower.pose().z()) / 1000;
    var beacon = part("D09-B5-T1-BEACON");
    assertThat(spire.pose().y() + spire.item().height()).isEqualTo(beacon.pose().y());
    var top = (beacon.pose().y() + tower.pose().y() + beacon.item().height()) / 1000;
    assertThat(top).isCloseTo(431.4, within(.001));
    assertThat(grid.get("skyline").values())
        .contains(json.valueToTree(new double[] {x, z, top, 32, 32}));
    assertThat(grid.get("windows").values())
        .contains(json.valueToTree(new double[] {x + 5, 10.4, z + 16.3}));
    var types =
        places.values().stream()
            .collect(Collectors.groupingBy(Station.Assembly::type, Collectors.counting()));
    assertThat(types)
        .containsEntry("BRIDGE", 3L)
        .containsEntry("FERRY", 6L)
        .containsEntry("PARK", 57L)
        .containsEntry("SUBSTATION", 19L)
        .containsEntry("TOWER", 214L)
        .containsEntry("RESIDENCE", 310L)
        .containsEntry("WORKSHOP", 85L)
        .containsEntry("CAMPUS", 11L);
  }

  @Test
  void streamsTheSilhouetteBeforeWindowDetailAndSeatedHardware() {
    var clearance = new HashMap<String, HardwareClearance>();
    var roots = new HashMap<String, String>();
    var worlds = new HashMap<String, double[]>();
    for (var place : city.assemblies()) {
      String parent = place.parent();
      roots.put(place.code(), parent == null ? place.code() : roots.get(parent));
      worlds.put(place.code(), world(worlds.get(parent), place.pose()));
    }
    var levels = new HashMap<String, Integer>();
    var supports = Set.of("hex-bolt", "washer");
    for (var part : city.parts()) {
      var root = roots.get(part.parent());
      clearance
          .computeIfAbsent(root, key -> new HardwareClearance())
          .add(part, world(worlds.get(part.parent()), part.pose()));
      var item = part.item();
      String level =
          supports.contains(item.generator())
              ? "L4"
              : item.code().startsWith("HC-L2-") ? "L2" : "L3";
      levels.merge(level, 1, Integer::sum);
    }
    assertThat(clearance.keySet()).isEqualTo(HarborCity.ROOTS);
    clearance.values().forEach(HardwareClearance::verify);
    assertThat(levels)
        .containsExactlyInAnyOrderEntriesOf(Map.of("L2", 4630, "L3", 67759, "L4", 3584));
  }

  private Station.Part part(String code) {
    return city.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }

  private static double[] world(double[] parent, Pose pose) {
    var local = SceneMath.local(pose.x(), pose.y(), pose.z(), pose.rx(), pose.ry(), pose.rz());
    return parent == null ? local : SceneMath.compose(parent, local);
  }
}
