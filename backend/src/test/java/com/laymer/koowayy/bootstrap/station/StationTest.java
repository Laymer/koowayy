package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.*;

import com.laymer.koowayy.bootstrap.SeedIds;
import com.laymer.koowayy.geometry.DefinitionValidator;
import java.math.BigDecimal;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StationTest {
  @Test
  void combinesIdenticalCatalogueEntriesAndRejectsConflictingStockAcrossPlants() {
    var heating = new Station();
    var nuclear = new Station(Station.NUCLEAR);
    var plants = java.util.List.of(heating, nuclear);
    for (var station : plants) {
      station.assembly(null, "RACK", "Rack", "SYSTEM", Pose.ORIGIN);
      station.part("RACK", "BOLT", Pipework.BOLT, Pose.ORIGIN);
    }
    heating.part("RACK", "NUT", Pipework.NUT, Pose.ORIGIN);
    assertThat(StationWriter.sharedCatalogue(plants)).containsExactly(Pipework.BOLT, Pipework.NUT);
    var conflict =
        Stock.generated(
            Pipework.NUT.code(),
            "Another nut",
            "ZINC",
            30,
            25,
            16,
            0.1,
            "hex-nut",
            Pipework.NUT.parameters());
    nuclear.part("RACK", "NUT", conflict, Pose.ORIGIN);
    assertThatIllegalArgumentException()
        .isThrownBy(() -> StationWriter.sharedCatalogue(plants))
        .withMessageContaining(Pipework.NUT.code());
    assertThatIllegalArgumentException()
        .isThrownBy(() -> StationWriter.installDemo(null, true, heating))
        .withMessageContaining("nuclear facility");
  }

  @Test
  void scopesRepeatedTagsToTheirPlantButRetainsOriginalJointLinks() {
    var heating = new Station();
    var nuclear = new Station(Station.NUCLEAR);
    for (Station station : java.util.List.of(heating, nuclear)) {
      station.assembly(null, "J-101", "Joint", "JOINT", Pose.ORIGIN);
      station.part("J-101", "B1", Pipework.BOLT, Pose.ORIGIN);
      station.part("J-101", "G", Pipework.GASKET, Pose.ORIGIN);
      station.part("J-101", "SPARE", Pipework.WASHER, Pose.ORIGIN);
    }
    assertThat(heating.plantCode()).isEqualTo("KDH-001");
    assertThat(heating.plantId()).isEqualTo(SeedIds.id("plant", "KDH-001"));
    assertThat(nuclear.plantId()).isEqualTo(SeedIds.id("plant", "MNP-001"));
    assertThat(nuclear.assemblyId(null)).isNull();
    assertThat(heating.assemblyId("J-101")).isEqualTo(SeedIds.id("assembly", "KDH-001/J-101"));
    assertThat(nuclear.assemblyId("J-101")).isEqualTo(SeedIds.id("assembly", "MNP-001/J-101"));
    assertThat(heating.parts())
        .extracting(Station.Part::code)
        .containsExactly("J-101-B01", "J-101-G01", "J-101-SPARE");
    assertThat(nuclear.parts())
        .extracting(Station.Part::code)
        .containsExactly("J-101-B1", "J-101-G", "J-101-SPARE");
    assertThat(heating.parts().getFirst().uuid())
        .isEqualTo(SeedIds.id("instance", "KDH-001/J-101-B01"));
    assertThat(nuclear.parts().getLast().uuid()).isNotEqualTo(heating.parts().getLast().uuid());
    assertThat(nuclear.definitions()).isEqualTo(heating.definitions());
    assertThatIllegalArgumentException().isThrownBy(() -> new Station(" "));
  }

  @Test
  void constructsTheSameAssembliesAndProbabilitiesOnEveryRun() {
    var first = sample();
    var second = sample();
    assertThat(first.assemblies()).isEqualTo(second.assemblies());
    assertThat(first.parts()).isEqualTo(second.parts());
    assertThat(
            first.assemblies().stream().filter(a -> a.parent() == null).map(Station.Assembly::code))
        .containsExactly(
            "SYS-100", "SYS-200", "SYS-300", "SYS-400", "SYS-500", "SYS-600", "SYS-700");
    assertThat(first.parts().stream().map(Station.Part::uuid)).doesNotHaveDuplicates();
    assertThat(first.parts().stream().map(Ratings::override)).contains(null, BigDecimal.ZERO);
    var mapper = JsonMapper.builder().build();
    for (var d : first.definitions()) {
      if (d.modelId() == null)
        DefinitionValidator.validateParameters(
            d.generator(), d.version(), mapper.valueToTree(d.parameters()));
      var r = Ratings.of(d);
      assertThat(r.properties()).containsKey(r.property());
      assertThat(r.percent()).isBetween(BigDecimal.ZERO, BigDecimal.valueOf(100));
    }
  }

  static Station sample() {
    var s = Layout.systems();
    Equipment.pump(
        s,
        Layout.SECONDARY,
        Layout.tag("P", 301),
        Pose.at(Layout.PUMPS.getFirst(), 0, Layout.PUMP_Z));
    Pipework.run(
        s,
        Layout.PRIMARY,
        "H-101",
        "SUPPLY",
        Pose.at(-15000, 2400, Layout.PRIMARY_SUPPLY_Z),
        Pose.at(15000, 2400, Layout.PRIMARY_SUPPLY_Z),
        15,
        true,
        true,
        200);
    StructuralBay.hall(s, Layout.STRUCTURE);
    return s;
  }

  @Test
  void rejectsOrphansDuplicatesNonFiniteTransformsAndConflictingStock() {
    Station s = Layout.systems();
    var base =
        Stock.generated(
            "BASE",
            "Test base",
            "CONCRETE",
            400,
            300,
            100,
            29,
            "concrete-slab",
            Map.of("lengthMm", 400, "widthMm", 300, "heightMm", 100));
    assertThatIllegalArgumentException()
        .isThrownBy(() -> s.part("UNKNOWN", "BASE", base, Pose.ORIGIN));
    assertThatIllegalArgumentException().isThrownBy(() -> Pose.at(0, Double.NaN, 0));
    s.part(Layout.STRUCTURE, "BASE", base, Pose.ORIGIN);
    assertThatIllegalArgumentException()
        .isThrownBy(() -> s.part(Layout.STRUCTURE, "BASE", base, Pose.ORIGIN));
    var other =
        Stock.generated(
            "BASE", "Another base", "FRAME", 400, 300, 100, 29, "concrete-slab", base.parameters());
    assertThatIllegalArgumentException()
        .isThrownBy(() -> s.part(Layout.STRUCTURE, "OTHER", other, Pose.ORIGIN));
    assertThat(s.parts()).hasSize(1);
  }
}
