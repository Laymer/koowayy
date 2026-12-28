package com.laymer.koowayy.scene;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.scene.SceneMath.Point;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.DoubleSummaryStatistics;
import java.util.HashMap;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

  // Local minima and maxima in mm, measured from the renderer for each schema example.
  @ParameterizedTest
  @CsvSource({
    "ball-valve-body-v1, -110, 0, -110, 160, 230, 110",
    "baseplate-v1, -150, 0, -125, 150, 20, 125",
    "blind-flange-v1, -110, -20, -110, 110, 0, 110",
    "box-enclosure-v1, -80, 0, -60, 80, 90, 60",
    "concrete-slab-v1, -3000, 0, -2000, 3000, 200, 2000",
    "electric-motor-v1, -80, 0, -140, 400, 270, 140",
    "exchanger-frame-v1, 0, 0, -240, 40, 1100, 240",
    "exchanger-plate-v1, 0, 0, -240, 4, 1100, 240",
    "flange-v1, -110, -20, -110, 110, 0, 110",
    "flange-v2, -110, -52, -110, 110, 0, 110",
    "gasket-v1, -81, 0, -81, 81, 2, 81",
    "handwheel-v1, -125, 0, -125, 125, 35, 125",
    "hex-bolt-v1, -13.856, -70, -12, 13.856, 10, 12",
    "hex-nut-v1, -13.856, 0, -12, 13.856, 13, 12",
    "pipe-clamp-v1, -98.15, -20, 0, 98.15, 20, 63.15",
    "pipe-elbow-v1, -57.15, 0, -57.15, 152.4, 209.55, 57.15",
    "pipe-reducer-v1, -57.15, 0, -57.15, 57.15, 100, 57.15",
    "pipe-support-v1, -100, 0, -75, 100, 171.425, 75",
    "pipe-tee-v1, -57.15, -105, -57.15, 105, 105, 57.15",
    "pressure-gauge-v1, -50, 0, -22.5, 50, 140, 22.5",
    "pressure-relief-valve-v1, -110, 0, -110, 180, 520, 110",
    "pressure-vessel-v1, -300, 0, -300, 300, 1500, 300",
    "pump-casing-v1, -140, 50, -150, 110, 480, 150",
    "railing-segment-v1, 0, -21.2, -21.2, 1200, 21.2, 21.2",
    "round-cover-v1, -130, 0, -130, 130, 90, 130",
    "shell-course-v1, -6000, 0, -6000, 6000, 2000, 0",
    "socket-screw-v1, -12, -60, -12, 12, 16, 12",
    "stair-tread-v1, 0, -30, -400, 270, 0, 400",
    "steel-beam-v1, 0, -100, -50, 1500, 100, 50",
    "steel-column-v1, -95, 0, -100, 95, 3000, 100",
    "straight-pipe-v1, -57.15, 0, -57.15, 57.15, 500, 57.15",
    "support-bracket-v1, 0, -160, -60, 200, 0, 60",
    "threaded-rod-v1, -8, 0, -8, 8, 1000, 8",
    "washer-v1, -15, 0, -15, 15, 3, 15"
  })
  void matchesRenderedBounds(
      String key, double x0, double y0, double z0, double x1, double y1, double z1)
      throws IOException {
    var file = "/geometry/" + key + ".schema.json";
    try (var stream = getClass().getResourceAsStream(file)) {
      var parameters = JSON.readTree(stream).get("examples").get(0);
      int version = key.lastIndexOf("-v");
      var geometry =
          new Definition.GeneratedGeometry(
              "GENERATED",
              key.substring(0, version),
              Integer.parseInt(key.substring(version + 2)),
              parameters);
      var part = definition(geometry, x1 - x0, z1 - z0, y1 - y0);
      var bounds = SceneMath.worldBounds(SceneMath.local(0, 0, 0, 0, 0, 0), part);
      assertPoint(bounds.min(), x0, y0, z0);
      assertPoint(bounds.max(), x1, y1, z1);
    }
  }

  @Test
  void projectedBoundsMatchAllEightRotatedCorners() {
    var random = new Random(0x5c3eL);
    var box = definition("box-enclosure", 160, 120, 90);
    for (int trial = 0; trial < 100; trial++) {
      var matrix =
          SceneMath.compose(
              SceneMath.local(-4, 2, 1, random.nextDouble(-180, 180), 90, 45),
              SceneMath.local(
                  3, -1, 4, 30, random.nextDouble(-180, 180), random.nextDouble(-180, 180)));
      var bounds = SceneMath.worldBounds(matrix, box);
      // Local origin is the centre of the base. Enumerating all corners is
      // independent of the production projection of centre and half extents.
      var min = new double[] {bounds.min().x(), bounds.min().y(), bounds.min().z()};
      var max = new double[] {bounds.max().x(), bounds.max().y(), bounds.max().z()};
      for (int axis = 0; axis < 3; axis++) {
        var stats = new DoubleSummaryStatistics();
        for (double x : new double[] {-0.08, 0.08})
          for (double y : new double[] {0, 0.09})
            for (double z : new double[] {-0.06, 0.06})
              stats.accept(
                  x * matrix[axis]
                      + y * matrix[4 + axis]
                      + z * matrix[8 + axis]
                      + matrix[12 + axis]);
        assertThat(min[axis])
            .as("trial %d min axis %d", trial, axis)
            .isCloseTo(stats.getMin(), within(1e-12));
        assertThat(max[axis])
            .as("trial %d max axis %d", trial, axis)
            .isCloseTo(stats.getMax(), within(1e-12));
      }
    }
  }

  @Test
  void locatesBothShellSweepsAfterAQuarterTurn() throws IOException {
    try (var stream = getClass().getResourceAsStream("/geometry/shell-course-v1.schema.json")) {
      var examples = JSON.readTree(stream).get("examples");
      var world = SceneMath.local(1, 2, 3, 0, 90, 0);
      var half = new Definition.GeneratedGeometry("GENERATED", "shell-course", 1, examples.get(0));
      var full = new Definition.GeneratedGeometry("GENERATED", "shell-course", 1, examples.get(1));
      var open = SceneMath.worldBounds(world, definition(half, 12000, 6000, 2000));
      assertPoint(open.min(), -5000, 2000, -3000);
      assertPoint(open.max(), 1000, 4000, 9000);
      var closed = SceneMath.worldBounds(world, definition(full, 9600, 9600, 3000));
      assertPoint(closed.min(), -3800, 2000, -1800);
      assertPoint(closed.max(), 5800, 5000, 7800);
    }
  }

  @Test
  void rotatesMotorShaftAndFeetFromTheDriveFace() {
    var geometry =
        new Definition.GeneratedGeometry(
            "GENERATED", "electric-motor", 1, JSON.readTree("{\"shaftLengthMm\":80}"));
    var bounds =
        SceneMath.worldBounds(
            SceneMath.local(0, 0, 0, 0, 90, 0), definition(geometry, 480, 280, 270));
    assertPoint(bounds.min(), -140, 0, -400);
    assertPoint(bounds.max(), 140, 270, 80);
  }

  @Test
  void usesTheHubUndersideAsTheImpellerOrigin() {
    var geometry =
        new Definition.ModelGeometry(
            "MODEL_FILE", "/api/v1/models/fc40d91c-9c31-45c5-9296-c134ab94b903");
    var bounds =
        SceneMath.worldBounds(
            SceneMath.local(0, 0, 0, 0, 0, 0), definition(geometry, 200, 200, 42));
    assertPoint(bounds.min(), -100, 0, -100);
    assertPoint(bounds.max(), 100, 42, 100);
  }

  private static void assertPoint(Point actual, double xMm, double yMm, double zMm) {
    assertThat(actual.x()).isCloseTo(xMm / 1000, within(1e-6));
    assertThat(actual.y()).isCloseTo(yMm / 1000, within(1e-6));
    assertThat(actual.z()).isCloseTo(zMm / 1000, within(1e-6));
  }

  private static Definition definition(String generator, int length, int width, int height) {
    var geometry =
        new Definition.GeneratedGeometry(
            "GENERATED", generator, 1, JSON.readTree("{\"lengthMm\":70}"));
    return definition(geometry, length, width, height);
  }

  private static Definition definition(
      Definition.Geometry geometry, double length, double width, double height) {
    var dimensions =
        new Definition.Dimensions(
            BigDecimal.valueOf(length), BigDecimal.valueOf(width), BigDecimal.valueOf(height));
    return new Definition(
        null, null, null, null, null, null, null, null, dimensions, null, geometry, null, null, 1);
  }
}
