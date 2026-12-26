package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import org.junit.jupiter.api.Test;

class EquipmentTest {
  private static Station.Part part(Station station, String code) {
    return station.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }

  private static Pose assembly(Station station, String code) {
    return station.assemblies().stream()
        .filter(a -> a.code().equals(code))
        .findFirst()
        .orElseThrow()
        .pose();
  }

  @Test
  void reusesStockAcrossTrainsAndKeepsConnectionsInThePumpFrame() {
    var station = Layout.systems();
    var ports = Equipment.pump(station, Layout.SECONDARY, "P-301", Pose.ORIGIN);
    var stock = station.definitions();
    var offset = new Pose(1500, 0, 700, 0, 90, 0);
    assertThat(Equipment.pump(station, Layout.SECONDARY, "P-302", offset)).isEqualTo(ports);
    assertThat(assembly(station, "P-302")).isEqualTo(offset);
    station.part(Layout.MAINTENANCE, "SPARE", Equipment.impeller(), Pose.ORIGIN);
    assertThat(station.definitions()).isEqualTo(stock);
    assertThat(station.parts().stream().filter(p -> p.item().equals(Equipment.impeller())))
        .extracting(Station.Part::code)
        .containsExactly("P-301-PUMP-IMPELLER", "P-302-PUMP-IMPELLER", "SYS-700-SPARE");
    assertThat(Equipment.impeller().modelId()).isNotNull();
    assertThat(ports.suction()).isEqualTo(new Pose(-140, 440, 0, 0, 0, 90));
    assertThat(ports.discharge()).isEqualTo(Pose.at(0, 720, 0));
    var parameters = part(station, "P-301-PUMP-CASING").item().parameters();
    for (String end : new String[] {"suction", "discharge"}) {
      assertThat(parameters)
          .containsEntry(end + "BoreDiameterMm", 107)
          .containsEntry(end + "FlangeDiameterMm", 220)
          .containsEntry(end + "BoltCircleDiameterMm", 180)
          .containsEntry(end + "BoltHoleDiameterMm", 18)
          .containsEntry(end + "BoltHoleCount", 8)
          .containsEntry("flangeThicknessMm", 20);
    }
  }

  @Test
  void pumpAndMotorShaftTipsMeetOnTheImpellerAxis() {
    var station = Layout.systems();
    Equipment.pump(station, Layout.SECONDARY, "P-301", Pose.ORIGIN);
    var pump = assembly(station, "P-301-PUMP");
    var motor = assembly(station, "P-301-MOTOR");
    var shaft = part(station, "P-301-PUMP-SHAFT");
    var rotor = part(station, "P-301-PUMP-IMPELLER");
    var drive = part(station, "P-301-MOTOR-BODY");
    double axis =
        motor.y()
            + drive.pose().y()
            + ((Number) drive.item().parameters().get("axisHeightMm")).doubleValue();
    double tip =
        motor.x()
            + drive.pose().x()
            - ((Number) drive.item().parameters().get("shaftLengthMm")).doubleValue();
    assertThat(axis).isEqualTo(pump.y() + shaft.pose().y()).isEqualTo(pump.y() + rotor.pose().y());
    assertThat(tip).isEqualTo(pump.x() + shaft.pose().x() + shaft.item().height());
    assertThat(shaft.pose().x()).isEqualTo(rotor.pose().x());
    assertThat(shaft.item().length()).isLessThan(42);
    assertThat(shaft.pose().rz()).isEqualTo(-90);
    assertThat(rotor.pose().rz()).isEqualTo(90);
    assertThat(motor.z() + drive.pose().z())
        .isEqualTo(pump.z() + shaft.pose().z())
        .isEqualTo(pump.z() + rotor.pose().z());
    assertThat(drive.pose().y()).isEqualTo(part(station, "P-301-MOTOR-RISER").item().height());
  }

  @Test
  void centresWashersAndBoltsOnAllFourHolesIncludingHalfMillimetreOffsets() {
    var station = Layout.systems();
    Equipment.mountingPlate(
        station, Layout.STRUCTURE, "BASE", 100, 200, 300, 300, 250, 20, 221, 171, 80);
    assertThat(station.parts()).hasSize(9);
    int number = 0;
    for (double x : new double[] {-10.5, 210.5}) {
      for (double z : new double[] {214.5, 385.5}) {
        String tag = "SYS-500-BASE-" + (++number);
        var washer = part(station, tag + "-WASHER");
        var bolt = part(station, tag + "-BOLT");
        assertThat(washer.pose()).isEqualTo(Pose.at(x, 220, z));
        assertThat(bolt.pose()).isEqualTo(Pose.at(x, 220 + washer.item().height(), z));
      }
    }
  }

  @Test
  void rejectsInsufficientWasherClearanceAndBoltEngagementBeforeAddingParts() {
    var station = Layout.systems();
    assertThatIllegalArgumentException()
        .isThrownBy(() ->
            Equipment.mountingPlate(
                station, Layout.STRUCTURE, "BASE", 0, 0, 0, 300, 250, 20, 275, 170, 80));
    assertThatIllegalArgumentException()
        .isThrownBy(() ->
            Equipment.mountingPlate(
                station, Layout.STRUCTURE, "BASE", 0, 0, 0, 300, 250, 20, 220, 170, 23));
    assertThat(station.parts()).isEmpty();
  }
}
