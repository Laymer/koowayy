package com.laymer.koowayy.bootstrap.station;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AccessStructuresTest {
  private final Station s = Layout.systems();

  @BeforeEach
  void install() {
    AccessStructures.install(s);
  }

  @Test
  void slabCarriesTheHallAndItsEmbeddedAnchors() {
    var slab = part("FD-501-SLAB");
    assertThat(slab.pose().y() + slab.item().height()).isZero();
    assertThat(slab.pose().y()).isLessThanOrEqualTo(-190);
    assertThat(slab.item().length()).isGreaterThanOrEqualTo(36500);
    assertThat(slab.item().width()).isGreaterThanOrEqualTo(22400);
    assertThat(s.parts()).hasSizeGreaterThan(1800);
    assertThat(s.parts()).extracting(Station.Part::uuid).doesNotHaveDuplicates();
  }

  @Test
  void utilitySpoolsCrossEverySupportAndTheirJointsFallBetweenFrames() {
    var origin = assembly("RACK-501").pose();
    for (String line : List.of("UT-501", "UT-502")) {
      var run = assembly(line);
      int direction = line.equals("UT-501") ? 1 : -1;
      assertThat(origin.x() + run.pose().x()).isEqualTo(-direction * 18000);
      for (int i = 0; i < 15; i++) {
        var shoe = part("RACK-501-" + line + "-SHOE-" + i);
        var cap = part("RACK-501-CAP-" + i);
        assertThat(shoe.pose().x()).isEqualTo(cap.pose().x());
        assertThat(shoe.pose().y()).isEqualTo(cap.pose().y() + cap.item().height() / 2);
        assertThat(shoe.pose().z()).isEqualTo(run.pose().z());
        assertThat(shoe.pose().y() + (double) shoe.item().parameters().get("axisHeightMm"))
            .isEqualTo(run.pose().y());
        int index = direction == 1 ? i + 1 : 15 - i;
        var pipe = part(line + "-S" + index);
        double offset = direction * (shoe.pose().x() - run.pose().x() - pipe.pose().x());
        assertThat(offset).isBetween(100d, pipe.item().height() - 100);
        if (index < 15) {
          var joint = assembly(line + "-J" + index);
          assertThat(joint.pose().x() + direction).isEqualTo(direction * index * 2400);
        }
      }
      assertThat(origin.x() + run.pose().x() + part(line + "-END").pose().x())
          .isEqualTo(direction * 18000);
    }
  }

  @Test
  void bothFlightsReachTheGalleryWithEvenRisesAndAlignedHandrails() {
    for (String code : List.of("STAIR-501", "STAIR-502")) {
      var origin = assembly(code).pose();
      assertThat(origin.z()).isEqualTo(assembly("WALK-501").pose().z());
      var steps =
          s.parts().stream()
              .filter(p -> p.parent().equals(code) && p.item().generator().equals("stair-tread"))
              .toList();
      assertThat(steps).hasSize(17);
      for (int i = 0; i < steps.size(); i++)
        assertThat(steps.get(i).pose()).isEqualTo(Pose.at(i * 250, (i + 1) * 180, 0));
      var last = steps.getLast();
      var panel = part("WALK-501-PANEL-0");
      double run = last.pose().x() + last.item().length();
      assertThat(Math.abs(origin.x()) - run).isEqualTo(Math.abs(panel.pose().x()));
      assertThat(last.pose().y() + 180).isEqualTo(panel.pose().y());
      var handrail = part(code + "-LEFT-RAIL-1000-16");
      double slope = Math.toRadians(handrail.pose().rz());
      assertThat(handrail.pose().y() + handrail.item().length() * Math.sin(slope))
          .isCloseTo(panel.pose().y() + 1000, within(1e-8));
      assertThat(handrail.pose().x() + handrail.item().length() * Math.cos(slope))
          .isCloseTo(run, within(1e-8));
    }
  }

  private Station.Assembly assembly(String code) {
    return s.assemblies().stream().filter(a -> a.code().equals(code)).findFirst().orElseThrow();
  }

  private Station.Part part(String code) {
    return s.parts().stream().filter(p -> p.code().equals(code)).findFirst().orElseThrow();
  }
}
