package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import org.junit.jupiter.api.Test;

class StationInventoryTest {
  // Separate racks keep this inventory test independent of the full equipment generator.
  static Station nuclearRackFixture() {
    var station = new Station(Station.NUCLEAR);
    for (int i = 1; i <= 10; i++) {
      String root = "NPP-" + 100 * i;
      station.assembly(null, root, root, "SYSTEM", Pose.at(0, 0, i * 3000));
      StructuralBay.rack(station, root, "RACK-" + i, Pose.ORIGIN, 32, 2400, 1000, 4000);
    }
    return station;
  }

  @Test
  void checksNuclearRootsAndAllowsDisconnectedFlangesOnlyInTheWorkshop() {
    rejects(new Station("UNKNOWN"), "Unknown station");
    var incomplete = new Station(Station.NUCLEAR);
    rejects(incomplete, "Missing or empty system");
    incomplete.assembly(null, Layout.PRIMARY, "Unexpected", "SYSTEM", Pose.ORIGIN);
    rejects(incomplete, "Unreachable assembly");

    var station = nuclearRackFixture();
    station.part("NPP-1000", "SPARE", Pipework.FLANGE, Pose.at(-2000, 200, 0));
    Pipework.joint(station, "NPP-1000", "J-101", Pose.at(-1000, 200, 0));
    var inventory = StationInventory.inspect(station);
    assertThat(inventory.bySystem()).hasSize(10);
    assertThat(inventory.instances()).isEqualTo(station.parts().size());

    Pipework.run(
        station,
        "NPP-700",
        "BARE",
        "RETURN",
        Pose.at(-2000, 100, 0),
        Pose.at(-1000, 100, 0),
        1,
        false,
        false,
        0);
    rejects(station, "Unmatched pipe connection");
    station.part("NPP-700", "LOOSE", Pipework.FLANGE, Pose.at(-2000, 400, 0));
    rejects(station, "Unmatched flange NPP-700-LOOSE");
  }

  @Test
  void rejectsUnpairedJointHardware() {
    var station = FullStation.generate();
    station.part("J-101", "EXTRA", Pipework.WASHER, Pose.at(0, 200, 0));
    rejects(station, "Unexpected joint hardware J-101-EXTRA");
  }

  @Test
  void reportIsStableAcrossInstallationsAndAccountsForEveryPart() {
    var station = FullStation.generate();
    var report = StationInventory.inspect(station);
    assertThat(report).isEqualTo(StationInventory.inspect(FullStation.generate()));
    assertThat(report.instances()).isEqualTo(station.parts().size()).isBetween(10000, 25000);
    assertThat(report.definitions()).isEqualTo(station.definitions().size());
    assertThat(report.assemblies()).isEqualTo(station.assemblies().size());
    assertThat(report.bySystem()).hasSize(7);
    assertThat(report.bySystem().values().stream().mapToInt(Integer::intValue).sum())
        .isEqualTo(report.instances());
    assertThat(report.sha256())
        .isEqualTo("1fae117b89a66826b92017918a2ea038c6c91979e5ebda0598155229b319271e");
    station.part(Layout.MAINTENANCE, "EXTRA", Pipework.WASHER, Pose.at(16000, 0, 500));
    assertThat(StationInventory.inspect(station).sha256()).isNotEqualTo(report.sha256());
  }

  @Test
  void rejectsSmallStationsAndRootsOutsideTheFunctionalHierarchy() {
    var station = Layout.systems();
    for (var system : station.assemblies())
      station.part(system.code(), "ITEM", Pipework.WASHER, Pose.ORIGIN);
    rejects(station, "Invalid instance count 7");
    station.assembly(null, "DETACHED", "Detached frame", "FRAME", Pose.ORIGIN);
    rejects(station, "Unreachable assembly DETACHED");
  }

  @Test
  void rejectsUnmatchedBareEndsAndUnrelatedHardwareInsideAHeader() {
    var station = FullStation.generate();
    Pipework.run(
        station,
        Layout.PRIMARY,
        "UNCONNECTED",
        "RETURN",
        Pose.at(1100, 6500, 500),
        Pose.at(1100, 6500, 850),
        1,
        false,
        false,
        0);
    rejects(station, "Unmatched pipe connection");
    station.part(
        Layout.STRUCTURE, "STRAY", Pipework.BOLT, Pose.at(-15800, 2060, Layout.PRIMARY_SUPPLY_Z));
    rejects(station, "Hardware clearance SYS-500-STRAY");
  }

  @Test
  void checksTheSealingGapAcrossSeparateAssembliesAndRejectsOffAxisBoltHoles() {
    var station = FullStation.generate();
    String system = Layout.MAINTENANCE;
    Pipework.hardware(station, system, "OFF-AXIS", Pose.at(0, 6000, 0), 20, 20);
    var blind =
        station.definitions().stream()
            .filter(item -> item.code().equals("HX-BLIND-100"))
            .findFirst()
            .orElseThrow();
    station.part(system, "CAP-A", blind, Pose.at(0, 6000, 0));
    rejects(station, "Misaligned flange faces OFF-AXIS");
    station.part(system, "CAP-B", blind, new Pose(0, 6002, 0, 180, 15, 0));
    rejects(station, "Misaligned bolt holes OFF-AXIS");
  }

  @Test
  void rejectsMissingBoltsInAnOtherwiseCompleteJoint() {
    var station = FullStation.generate();
    station.assembly(
        Layout.MAINTENANCE, "PARTIAL", "Missing hardware", "JOINT", Pose.at(9000, 6000, 0));
    station.part("PARTIAL", "G", Pipework.GASKET, Pose.ORIGIN);
    station.part("PARTIAL", "F1", Pipework.FLANGE, Pose.ORIGIN);
    station.part("PARTIAL", "F2", Pipework.FLANGE, new Pose(0, 2, 0, 180, 0, 0));
    station.part("PARTIAL", "WL1", Pipework.WASHER, Pose.at(90, -23, 0));
    station.part("PARTIAL", "WU1", Pipework.WASHER, Pose.at(90, 22, 0));
    rejects(station, "Missing hex-bolt PARTIAL-B1");
  }

  private static void rejects(Station station, String message) {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> StationInventory.inspect(station))
        .withMessageContaining(message);
  }
}
