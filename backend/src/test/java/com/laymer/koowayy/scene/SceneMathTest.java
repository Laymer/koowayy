package com.laymer.koowayy.scene;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.scene.SceneMath.Point;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class SceneMathTest {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  record Fixture(List<Node> nodes) {}

  record Node(
      UUID id, UUID parentId, Point position, Point rotation, double[] expectedWorldMatrix) {}

  @Test
  void composesNestedTransformsFromTheSharedFixture() {
    var file = Path.of("../contracts/examples/TransformFixture.json").toFile();
    var fixture = JSON.readValue(file, Fixture.class);
    var matrices = new HashMap<UUID, double[]>();
    assertThat(fixture.nodes()).isNotEmpty();
    for (var node : fixture.nodes()) {
      var p = node.position();
      var r = node.rotation();
      var local = SceneMath.local(p.x(), p.y(), p.z(), r.x(), r.y(), r.z());
      var world =
          node.parentId() == null ? local : SceneMath.compose(matrices.get(node.parentId()), local);
      assertThat(world)
          .as("World matrix of %s", node.id())
          .containsExactly(node.expectedWorldMatrix(), within(1e-9));
      matrices.put(node.id(), world);
    }
  }

  @Test
  void usesSealingFacesAndLowerFacesForTheJointStack() {
    var flange = definition("flange", 220, 220, 20);
    var lower = SceneMath.worldBounds(SceneMath.local(0, 0, 0, 0, 0, 0), flange);
    var upper = SceneMath.worldBounds(SceneMath.local(0, 0.002, 0, 180, 0, 0), flange);
    var washer =
        SceneMath.worldBounds(
            SceneMath.local(0.09, 0.022, 0, 0, 0, 0), definition("washer", 30, 30, 3));
    assertThat(lower.max().y()).isZero();
    assertThat(upper.min().y()).isCloseTo(0.002, within(1e-12));
    assertThat(upper.max().y()).isCloseTo(washer.min().y(), within(1e-12));
    var combined = lower.union(upper).union(washer);
    assertThat(combined.min().y()).isCloseTo(-0.02, within(1e-12));
    assertThat(combined.max().y()).isCloseTo(0.025, within(1e-12));
    assertThat(combined.max().x()).isCloseTo(0.11, within(1e-12));
  }

  @Test
  void rotatesTheOffsetOfTheBoltBearingFaceAndExchangesAxes() {
    var bolt = definition("hex-bolt", 28, 24, 80);
    var box = SceneMath.worldBounds(SceneMath.local(1, 2, 3, 0, 0, 90), bolt);
    // The local shank points along world +X, the head along -X.
    assertThat(box.min().x()).isCloseTo(0.99, within(1e-12));
    assertThat(box.max().x()).isCloseTo(1.07, within(1e-12));
    assertThat(box.max().y()).isCloseTo(2.014, within(1e-12));
    assertThat(box.max().z()).isCloseTo(3.012, within(1e-12));
  }

  private static Definition definition(String generator, int length, int width, int height) {
    var dimensions =
        new Definition.Dimensions(
            BigDecimal.valueOf(length), BigDecimal.valueOf(width), BigDecimal.valueOf(height));
    var geometry =
        new Definition.GeneratedGeometry(
            "GENERATED", generator, 1, JSON.readTree("{\"lengthMm\":70}"));
    return new Definition(
        null, null, null, null, null, null, null, null, dimensions, null, geometry, null, null, 1);
  }
}
