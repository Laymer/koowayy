package com.laymer.koowayy.scene;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.scene.SceneBuilder.Chunk;
import com.laymer.koowayy.scene.SceneBuilder.Descriptor;
import com.laymer.koowayy.scene.SceneBuilder.Manifest;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.annotation.JsonDeserialize;
import tools.jackson.databind.json.JsonMapper;

/** Split the migrated joint into two independently staged chunks under the migrator role. */
public final class SceneStoreChecks {
  @JsonDeserialize(as = Definition.GeneratedGeometry.class)
  private interface JointGeometry {}

  private static final JsonMapper JSON =
      JsonMapper.builder().addMixIn(Definition.Geometry.class, JointGeometry.class).build();
  private static final String SNAPSHOT =
      """
      SELECT jsonb_build_array(
        (SELECT to_jsonb(p) FROM plant p),
        (SELECT jsonb_agg(a ORDER BY id) FROM assembly a),
        (SELECT payload FROM scene_manifest),
        (SELECT jsonb_agg(c ORDER BY id) FROM scene_chunk c),
        (SELECT jsonb_agg(m ORDER BY part_instance_id) FROM scene_chunk_member m),
        (SELECT jsonb_agg(s ORDER BY assembly_id) FROM assembly_summary s))::text
      """;

  private SceneStoreChecks() {}

  public static void verify(DataSource source) {
    var jdbc = JdbcClient.create(source);
    var transactions = new JdbcTransactionManager(source);
    var tx = new TransactionTemplate(transactions);
    var reader = new TransactionTemplate(transactions);
    reader.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    var store = new SceneStore(jdbc, JSON);
    var snapshot = jdbc.sql(SNAPSHOT);
    String original = snapshot.query(String.class).single();
    var scene =
        JSON.readValue(
            jdbc.sql("SELECT payload::text FROM scene_manifest").query(String.class).single(),
            Manifest.class);
    var joint =
        JSON.readValue(
            jdbc.sql("SELECT payload::text FROM scene_chunk").query(String.class).single(),
            Chunk.class);
    var plant = scene.plantId();
    var revision = scene.sceneRevision();
    var boxes = new HashMap<UUID, Bounds>();
    jdbc.sql("SELECT part_instance_id,bounds::text FROM scene_chunk_member")
        .query(rs -> {
          boxes.put(rs.getObject(1, UUID.class), JSON.readValue(rs.getString(2), Bounds.class));
        });

    var first = split(joint, 0, 1);
    var second = split(joint, 1, joint.instances().size());
    var roots = List.of(first.chunk(), second.chunk());
    var combined = manifest(scene, plant, revision, roots);
    var mismatched =
        List.of(
            manifest(scene, UUID.randomUUID(), revision, roots),
            manifest(scene, plant, revision + 1, roots));

    assertThatIllegalStateException().isThrownBy(store::begin).withMessageContaining("transaction");
    tx.executeWithoutResult(status -> {
      store.begin();
      // A stage must agree with the chunk and all preceding stages.
      for (var wrong : mismatched) {
        assertThatIllegalStateException()
            .isThrownBy(() -> stage(store, wrong, first, boxes, false))
            .withMessageContaining("Invalid scene chunk");
      }
      assertThatIllegalStateException()
          .isThrownBy(() ->
              store.stage(
                  plant, revision, List.of(first.chunk()), List.of(first), List.of(), Map.of()))
          .withMessageContaining("Unbounded member");
      assertThatIllegalStateException()
          .isThrownBy(() ->
              store.stage(
                  plant, revision, List.of(first.chunk()), List.of(first), List.of(), boxes))
          .withMessageContaining("Missing chunks");
      for (var incomplete : List.of(List.<Chunk>of(), List.of(first))) {
        assertThatIllegalStateException()
            .isThrownBy(() -> store.stage(plant, revision, roots, incomplete, List.of(), boxes))
            .withMessageContaining("Missing chunks");
      }
      stage(store, scene, first, boxes, true);
      for (var wrong : mismatched) {
        assertThatIllegalStateException()
            .isThrownBy(() -> stage(store, wrong, second, boxes, false))
            .withMessageContaining("Mixed plants or revisions");
        assertThatIllegalStateException()
            .isThrownBy(() -> store.finish(wrong))
            .withMessageContaining("Manifest");
      }
      assertThatIllegalStateException()
          .isThrownBy(() -> store.finish(combined))
          .withMessageContaining("Manifest");
      stage(store, scene, second, boxes, false);
      assertThat(snapshot.query(String.class).single()).isEqualTo(original);
      assertThatIllegalStateException()
          .isThrownBy(() -> store.finish(manifest(scene, plant, revision, roots.reversed())))
          .withMessageContaining("Manifest");
      store.finish(combined);
      assertThat(jdbc.sql("SELECT scene_revision FROM plant").query(Long.class).single())
          .isEqualTo(revision + 1);
      assertThat(jdbc.sql("SELECT count(*) FROM scene_chunk_member").query(Integer.class).single())
          .isEqualTo(boxes.size());
      reader.executeWithoutResult(
          other -> assertThat(snapshot.query(String.class).single()).isEqualTo(original));
      status.setRollbackOnly();
    });
    assertThat(snapshot.query(String.class).single()).isEqualTo(original);

    assertThatIllegalStateException()
        .isThrownBy(() ->
            tx.executeWithoutResult(status -> {
              store.begin();
              stage(store, scene, first, boxes, true);
              store.finish(manifest(scene, plant, revision, List.of(first.chunk())));
            }))
        .withMessageContaining("Incomplete scene projection");

    assertThatIllegalStateException()
        .isThrownBy(() ->
            tx.executeWithoutResult(
                status -> store.publish(scene, List.of(joint), List.of(), boxes)))
        .withMessageContaining("Incomplete scene projection");

    assertThatThrownBy(() ->
            tx.executeWithoutResult(status -> {
              store.begin();
              stage(store, scene, first, boxes, true);
              stage(store, scene, joint, boxes, false);
              store.finish(manifest(scene, plant, revision, List.of(first.chunk(), joint.chunk())));
            }))
        .isInstanceOf(DuplicateKeyException.class);
    // Fail the final compare-and-set after replacing all projection rows.
    assertThatIllegalStateException()
        .isThrownBy(() ->
            tx.executeWithoutResult(status -> {
              jdbc.sql("UPDATE plant SET scene_revision=scene_revision+1").update();
              store.publish(combined, List.of(first, second), joint.assemblies(), boxes);
            }))
        .withMessageContaining("Stale scene revision");
    assertThat(snapshot.query(String.class).single()).isEqualTo(original);
  }

  private static Manifest manifest(
      Manifest original, UUID plant, long revision, List<Descriptor> roots) {
    return new Manifest(
        plant,
        revision,
        original.bounds(),
        original.camera(),
        original.rootAssemblies(),
        original.proxies(),
        roots,
        original.materials());
  }

  private static Chunk split(Chunk joint, int start, int end) {
    var members = joint.instances().subList(start, end);
    var root = joint.chunk();
    var descriptor =
        new Descriptor(
            UUID.randomUUID(),
            root.assemblyId(),
            root.bounds(),
            root.geometricErrorM(),
            root.level(),
            members.size());
    return new Chunk(
        joint.plantId(),
        joint.sceneRevision(),
        descriptor,
        List.of(),
        List.of(),
        joint.assemblies(),
        joint.definitions(),
        members,
        joint.materials());
  }

  private static void stage(
      SceneStore store, Manifest scene, Chunk chunk, Map<UUID, Bounds> boxes, boolean summaries) {
    var subset = new HashMap<UUID, Bounds>();
    for (var part : chunk.instances()) subset.put(part.id(), boxes.get(part.id()));
    store.stage(
        scene.plantId(),
        scene.sceneRevision(),
        List.of(chunk.chunk()),
        List.of(chunk),
        summaries ? chunk.assemblies() : List.of(),
        subset);
  }
}
