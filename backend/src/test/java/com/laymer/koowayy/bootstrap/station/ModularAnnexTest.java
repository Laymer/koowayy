package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ModularAnnexTest {
  @Test
  void linkedDemoFeedsBothMetersFromSixteenModulesInAdditionToTheOriginalTenUnits() {
    var city = HarborCity.generate();
    var plant = NuclearCampus.generate(city);
    var inventory = StationInventory.inspect(plant);
    assertThat(inventory.instances()).isEqualTo(182933);
    assertThat(inventory.assemblies()).isEqualTo(11130);
    assertThat(inventory.definitions()).isEqualTo(275);
    assertThat(inventory.bySystem()).hasSize(11).containsEntry("GRID", 2653);
    assertThat(inventory.sha256())
        .isEqualTo("3842813d21b7bd55758b0bbbecd4307c79b34676f8313229af2f5c198b070a6d");
    var mapper = JsonMapper.builder().build();
    JsonNode flow = mapper.valueToTree(plant.properties("GRID").get("energyFlow"));
    JsonNode intake = mapper.valueToTree(city.properties("INTAKE").get("cityGrid"));
    for (var meter : List.of(flow, intake)) {
      assertThat(meter.get("unitCount").asInt()).isEqualTo(10);
      assertThat(meter.get("netPowerPerUnitGw").asDouble()).isEqualTo(2);
      assertThat(meter.get("reserveUnits").asInt()).isEqualTo(16);
      assertThat(meter.get("reserveUnitMw").asInt()).isEqualTo(300);
    }
    assertThat(flow.get("paths").size()).isEqualTo(10);
    assertThat(intake.get("paths").size()).isEqualTo(18);
    assertThat(flow.get("skyline")).isEqualTo(intake.get("skyline"));
    var paths = flow.get("reservePaths");
    assertThat(paths.size()).isEqualTo(16);
    var assemblies = plant.assemblies();
    assertThat(assemblies)
        .anyMatch(
            a -> a.code().equals("ANNEX") && a.type().equals("GROUP") && a.parent().equals("GRID"));
    var modules = assemblies.stream().filter(a -> "ANNEX".equals(a.parent())).toList();
    assertThat(modules).hasSize(16);
    var components =
        plant.parts().stream()
            .filter(p -> p.parent().startsWith("SMR-"))
            .collect(Collectors.toMap(Station.Part::code, Function.identity()));
    int total = 0;
    for (int i = 0; i < modules.size(); i++) {
      var module = modules.get(i);
      var code = module.code();
      assertThat(plant.properties(code)).containsExactlyEntriesOf(Map.of("netPowerMw", 300));
      total += (int) plant.properties(code).get("netPowerMw");
      assertThat(components)
          .containsKeys(
              code + "-SHELL", code + "-TURBINE", code + "-GENERATOR", code + "-MAST-PLATE-4-BOLT");
      var terminal = components.get(code + "-TERMINAL");
      double x = (module.pose().x() + terminal.pose().x()) / 1000;
      double y = (terminal.pose().y() + terminal.item().height()) / 1000;
      double z = module.pose().z() / 1000;
      var line = y + components.get(code + "-RISE").item().height() / 1000;
      var routeZ = z + components.get(code + "-FEED").item().height() / 1000;
      var route =
          List.of(
              List.of(x, y, z),
              List.of(x, line, z),
              List.of(x, line, routeZ),
              List.of(193., line, routeZ),
              List.of(193., line, -10.),
              List.of(209., line, -10.));
      JsonNode expected = mapper.valueToTree(route);
      assertThat(paths.get(i)).isEqualTo(expected);
      assertThat(paths.get(i).get(5)).isEqualTo(flow.get("paths").get(0).get(5));
    }
    assertThat(total).isEqualTo(4800);
  }
}
