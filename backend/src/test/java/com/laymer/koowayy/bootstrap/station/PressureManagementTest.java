package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class PressureManagementTest {
  private final Station station = Layout.systems();

  @BeforeEach
  void install() {
    PressureManagement.install(station);
  }

  @Test
  void branchesFromTheReturnTeeAndKeepsReliefInletsOnTheUnisolatedManifold() {
    assertThat(assembly("PM-400").pose()).isEqualTo(Pose.at(14000, 0, 3205));
    assertThat(assembly("PM-L4350").pose()).isEqualTo(Pose.at(0, 440, 0));
    assertThat(parts("pipe-tee")).hasSize(6);
    assertThat(parts("pressure-relief-valve"))
        .hasSize(2)
        .allSatisfy(relief -> {
          int z = (int) assembly(relief.parent()).pose().z();
          assertThat(parts("pipe-tee"))
              .extracting(Station.Part::pose)
              .contains(new Pose(0, 440, z - 3205, 90, 90, 0));
          var inlet = assembly(relief.parent() + "-IN");
          var hardware = assembly(relief.parent() + "-IN-J");
          assertThat(inlet.pose()).isEqualTo(Pose.at(0, 545, 0));
          assertThat(hardware.pose().y() + 2).isEqualTo(relief.pose().y());
          assertThat(assembly(relief.parent() + "-OUT").pose()).isEqualTo(Pose.at(182, 1010, 0));
        });
  }

  @Test
  void eachExpansionVesselHasAnIsolationGroupAndACrownGauge() {
    assertThat(parts("pressure-vessel"))
        .hasSize(4)
        .allSatisfy(shell -> {
          String code = shell.parent();
          var placement = assembly(code).pose();
          assertThat(assembly(code + "-ISO").pose().x()).isEqualTo(105);
          assertThat(assembly(code + "-NECK").pose().y()).isEqualTo(850);
          double x = placement.x() + (placement.ry() == 180 ? -1 : 1) * shell.pose().x();
          assertThat(assembly("PI-" + code).pose())
              .isEqualTo(Pose.at(x, shell.pose().y() + shell.item().height(), placement.z()));
        });
    assertThat(parts("ball-valve-body")).hasSize(6);
    assertThat(parts("handwheel")).hasSize(6);
    assertThat(assembly("MU-420-UPSTREAM").type()).isEqualTo("VALVE_GROUP");
    assertThat(assembly("MU-420-DOWNSTREAM").type()).isEqualTo("VALVE_GROUP");
  }

  @Test
  void monitorsTheManifoldAndRestsTheCableTraysOnBrackets() {
    assertThat(parts("pressure-gauge")).hasSize(6);
    assertThat(assembly("FT-602").parent()).isEqualTo(Layout.INSTRUMENTS);
    assertThat(assembly("TT-601").parent()).isEqualTo(Layout.INSTRUMENTS);
    var trays =
        parts("steel-beam").stream().filter(p -> p.item().code().equals("PM-TRAY")).toList();
    assertThat(trays)
        .hasSize(2)
        .allSatisfy(tray -> {
          double bottom = tray.pose().y() - tray.item().width() / 2;
          assertThat(parts("support-bracket"))
              .filteredOn(b ->
                  b.pose().z() >= tray.pose().z()
                      && b.pose().z() < tray.pose().z() + tray.item().length())
              .hasSize(2)
              .allSatisfy(bracket -> assertThat(bracket.pose().y()).isEqualTo(bottom));
        });
  }

  private Station.Assembly assembly(String code) {
    return station.assemblies().stream()
        .filter(a -> a.code().equals(code))
        .findFirst()
        .orElseThrow();
  }

  private List<Station.Part> parts(String generator) {
    return station.parts().stream().filter(p -> p.item().generator().equals(generator)).toList();
  }
}
