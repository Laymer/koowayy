package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class HeatTransferTest {
  private final Station station = Layout.systems();

  HeatTransferTest() {
    HeatTransfer.install(station);
  }

  private List<Station.Part> parts(String parent, String generator) {
    return station.parts().stream()
        .filter(p -> p.parent().equals(parent) && generator.equals(p.item().generator()))
        .toList();
  }

  @Test
  void packsFitBetweenFramesWithTiesPassingThroughTheDrilledPattern() {
    for (String pack : List.of("HX-201-PACK", "HX-202-PACK", "HX-203-PACK")) {
      var frames = parts(pack, "exchanger-frame");
      assertThat(frames).hasSize(2);
      var plates = parts(pack, "exchanger-plate");
      assertThat(plates).hasSize(150);
      double start = frames.getFirst().item().length();
      for (var plate : plates) {
        assertThat(plate.pose()).isEqualTo(Pose.at(start, 0, 0));
        start += plate.item().length();
      }
      assertThat(frames.getLast().pose().x()).isEqualTo(start);
      var frame = frames.getFirst().item();
      var ties = parts(pack, "threaded-rod");
      assertThat(ties).hasSize(12);
      for (var rod : ties) {
        assertThat(Math.abs(rod.pose().z())).isEqualTo(frame.width() / 2 - 28);
        assertThat(rod.pose().y())
            .isEqualTo(((int) (rod.pose().y() * 6 / frame.height()) + 0.5) * frame.height() / 6);
        assertThat(rod.pose().rz()).isEqualTo(-90);
        assertThat(rod.pose().x() + rod.item().height()).isEqualTo(start + frame.length() + 40);
      }
      assertThat(parts(pack, "washer")).hasSize(24);
      assertThat(parts(pack, "hex-nut")).hasSize(24);
    }
  }

  @Test
  void teesLeaveBareEndsForPumpsAndPressureManagement() {
    for (String header : List.of("HDR-301", "HDR-302")) {
      boolean supply = header.equals("HDR-301");
      var tees = parts(header, "pipe-tee");
      assertThat(tees).hasSize(supply ? 7 : 8);
      var outgoing =
          tees.stream().filter(p -> p.pose().rx() == -90).map(p -> p.pose().x()).toList();
      for (int pump : Layout.PUMPS)
        assertThat(outgoing).contains((double) (supply ? pump : pump - 1100));
      if (!supply) assertThat(outgoing).contains(14000.0);
      assertThat(tees)
          .allSatisfy(t -> {
            assertThat(t.pose().rz()).isEqualTo(-90);
            assertThat(t.item().parameters()).containsEntry("branchLengthMm", 105);
          });
    }
  }

  @Test
  void twelveBranchesConnectTheCorrectPortsWithTwoMillimetreSeals() {
    Map<String, Station.Assembly> assemblies =
        station.assemblies().stream()
            .collect(Collectors.toMap(Station.Assembly::code, Function.identity()));
    for (String header : List.of("HDR-101", "HDR-102", "HDR-301", "HDR-302")) {
      boolean primary = header.startsWith("HDR-1");
      int side = primary ? -1 : 1;
      int y = header.endsWith("1") ? 2000 : 440;
      for (int i = 0; i < Layout.EXCHANGERS.size(); i++) {
        String code = header + "-B" + (i + 1);
        Pose start = assemblies.get(code).pose();
        assertThat(start)
            .isEqualTo(
                Pose.at(
                    Layout.EXCHANGERS.get(i) + side * 350,
                    y,
                    assemblies.get(header).pose().z() - side * 105));
        assertThat(parts(header, "pipe-tee"))
            .extracting(Station.Part::pose)
            .contains(new Pose(start.x(), 0, 0, 90 * side, 0, -90));
        Pose joint = assemblies.get(code + "-J").pose();
        assertThat(joint.rx()).isEqualTo(-side * 90);
        assertThat(start.z() + joint.z() - side * 2).isEqualTo(Layout.EXCHANGER_Z + side * 550);
        assertThat(parts(code + "-V", "ball-valve-body")).hasSize(1);
        if (primary && y == 2000) {
          assertThat(parts(code + "-STR", "pressure-gauge")).hasSize(1);
          assertThat(parts(code + "-STR", "round-cover")).hasSize(1);
        }
      }
    }
    assertThat(station.parts().stream().filter(p -> p.item().generator().equals("blind-flange")))
        .hasSize(4 + 12 + 3);
  }
}
