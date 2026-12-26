package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import org.junit.jupiter.api.Test;

class StructuralBayTest {
  private final Station s = Layout.systems();

  @Test
  void hallSharesCornersAndLeavesRoofOpen() {
    StructuralBay.hall(s, Layout.STRUCTURE);
    assertThat(s.parts()).hasSize(300);
    var posts =
        s.assemblies().stream()
            .filter(a -> a.type().equals("COLUMN"))
            .map(Station.Assembly::pose)
            .toList();
    assertThat(posts).hasSize(20).doesNotHaveDuplicates();
    for (int x = -18000; x <= 18000; x += 6000) {
      assertThat(posts).contains(Pose.at(x, 0, -11000), Pose.at(x, 0, 11000));
    }
    for (int z = -5500; z <= 5500; z += 5500) {
      assertThat(posts).contains(Pose.at(-18000, 0, z), Pose.at(18000, 0, z));
    }
    assertThat(parts("steel-column"))
        .hasSize(20)
        .allSatisfy(post -> assertThat(post.pose().y() + post.item().height()).isEqualTo(9000));
    assertThat(parts("steel-beam"))
        .hasSize(20)
        .allSatisfy(beam -> {
          assertThat(beam.pose().y() + beam.item().height() / 2).isEqualTo(9000);
          if (beam.pose().ry() == 0) {
            assertThat(Math.abs(beam.pose().z())).isEqualTo(11000);
            assertThat(beam.item().length()).isEqualTo(6000 - 300);
          } else {
            assertThat(Math.abs(beam.pose().x())).isEqualTo(18000);
            assertThat(beam.item().length()).isEqualTo(5500 - 10);
          }
        });
  }

  @Test
  void rackSharesIntermediateFramesAndReusesDefinitions() {
    var origin = new Pose(100, 0, 500, 0, -90, 0);
    StructuralBay.rack(s, Layout.STRUCTURE, "R1", origin, 4, 6000, 1800, 4500);
    assertThat(s.parts()).hasSize(153);
    assertThat(parts("steel-column")).hasSize(10);
    assertThat(parts("steel-beam")).hasSize(13);
    var caps = parts("steel-beam").stream().filter(p -> p.pose().ry() == -90).toList();
    assertThat(caps)
        .extracting(p -> p.pose().x())
        .containsExactly(0d, 6000d, 12000d, 18000d, 24000d);
    assertThat(caps)
        .allSatisfy(cap -> {
          assertThat(cap.pose().y() + cap.item().height() / 2).isEqualTo(4500);
          assertThat(cap.pose().z()).isEqualTo(-970);
          assertThat(cap.item().length()).isEqualTo(1940);
        });
    var catalogue = s.definitions();
    StructuralBay.rack(s, Layout.STRUCTURE, "R2", Pose.ORIGIN, 2, 6000, 1800, 4500);
    assertThat(s.definitions()).isEqualTo(catalogue);
  }

  @Test
  void rodsFollowThePlateHolesAndExtendAboveNuts() {
    StructuralBay.hall(s, Layout.STRUCTURE);
    StructuralBay.rack(s, Layout.STRUCTURE, "R1", Pose.ORIGIN, 1, 6000, 1800, 4500);
    for (var plate : parts("baseplate")) {
      var parameters = plate.item().parameters();
      var hardware = s.parts().stream().filter(p -> p.parent().equals(plate.parent())).toList();
      double x = (int) parameters.get("holeSpacingXMm") / 2.0;
      double z = (int) parameters.get("holeSpacingZMm") / 2.0;
      for (double dx : new double[] {-x, x}) {
        for (double dz : new double[] {-z, z}) {
          var stack =
              hardware.stream().filter(p -> p.pose().x() == dx && p.pose().z() == dz).toList();
          assertThat(stack)
              .extracting(p -> p.item().generator())
              .containsExactly("threaded-rod", "washer", "hex-nut");
          var rod = stack.get(0);
          var washer = stack.get(1);
          var nut = stack.get(2);
          assertThat(rod.pose().y()).isNegative();
          assertThat(rod.item().length()).isLessThan((int) parameters.get("holeDiameterMm"));
          assertThat(washer.pose().y()).isEqualTo(plate.item().height());
          assertThat(nut.pose().y()).isEqualTo(washer.pose().y() + washer.item().height());
          assertThat(rod.pose().y() + rod.item().height())
              .isGreaterThan(nut.pose().y() + nut.item().height());
        }
      }
    }
  }

  @Test
  void overlappingBasesFailBeforeAddingTheRack() {
    assertThrows(
        IllegalArgumentException.class,
        () -> StructuralBay.rack(s, Layout.STRUCTURE, "R", Pose.ORIGIN, 2, 200, 1200, 4000));
    assertThat(s.parts()).isEmpty();
    assertThat(s.assemblies()).extracting(Station.Assembly::code).doesNotContain("R");
  }

  private List<Station.Part> parts(String generator) {
    return s.parts().stream().filter(p -> p.item().generator().equals(generator)).toList();
  }
}
