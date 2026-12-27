package com.laymer.koowayy.scene;

import com.laymer.koowayy.scene.SceneBuilder.Assembly;
import com.laymer.koowayy.scene.SceneBuilder.Chunk;
import com.laymer.koowayy.scene.SceneBuilder.Descriptor;
import com.laymer.koowayy.scene.SceneBuilder.Manifest;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.json.JsonMapper;

/** The builder holds the plant row lock until the entire replacement commits. */
final class SceneStore {
  private final JdbcClient jdbc;
  private final JsonMapper json;
  private final List<Descriptor> stagedRoots = new ArrayList<>();
  private UUID stagedPlant;
  private long stagedRevision;
  private int memberBatches;

  SceneStore(JdbcClient jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  private record Pending(UUID parent, Descriptor descriptor) {}

  private record Node(UUID id, UUID parent, Chunk payload) {}

  private record Member(UUID chunk, UUID part, int ordinal, Bounds bounds) {}

  void publish(
      Manifest manifest, List<Chunk> chunks, List<Assembly> assemblies, Map<UUID, Bounds> boxes) {
    begin();
    stage(
        manifest.plantId(),
        manifest.sceneRevision(),
        manifest.rootChunks(),
        chunks,
        assemblies,
        boxes);
    finish(manifest);
  }

  private static void requireTransaction() {
    if (!TransactionSynchronizationManager.isActualTransactionActive())
      throw new IllegalStateException("Scene publication requires a transaction");
  }

  void begin() {
    requireTransaction();
    // The migrator owns the schema but has no database TEMP privilege. Serialize the
    // transaction-local lifetime of these shared names, including across different plants.
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended('koowayy.scene.publication',0))")
        .query((row, index) -> true)
        .single();
    jdbc.sql("CREATE UNLOGGED TABLE next_nodes(id uuid PRIMARY KEY,parent uuid,payload jsonb)")
        .update();
    jdbc.sql(
            "CREATE UNLOGGED TABLE next_members(chunk uuid,part uuid,ordinal integer,bounds jsonb,batch integer)")
        .update();
    jdbc.sql(
            """
            CREATE UNLOGGED TABLE next_summaries(id uuid PRIMARY KEY,children integer,assemblies integer,
              parts integer,matrix jsonb,bounds jsonb)
            """)
        .update();
    stagedRoots.clear();
    stagedPlant = null;
    memberBatches = 0;
  }

  /** Stage a complete forest, retaining only its root descriptors between calls. */
  void stage(
      UUID plant,
      long revision,
      List<Descriptor> roots,
      List<Chunk> chunks,
      List<Assembly> assemblies,
      Map<UUID, Bounds> boxes) {
    requireTransaction();
    if (stagedPlant != null && (!stagedPlant.equals(plant) || stagedRevision != revision))
      throw new IllegalStateException("Mixed plants or revisions in staged scene");
    var nodes = validate(plant, revision, roots, chunks, boxes);
    write(nodes, assemblies, boxes);
    stagedPlant = plant;
    stagedRevision = revision;
    stagedRoots.addAll(roots);
  }

  void finish(Manifest manifest) {
    requireTransaction();
    var plant = manifest.plantId();
    var revision = manifest.sceneRevision();
    if (!plant.equals(stagedPlant)
        || revision != stagedRevision
        || !stagedRoots.equals(manifest.rootChunks()))
      throw new IllegalStateException("Manifest does not match staged scene");
    // A bulk index build checks membership across roots without retaining every ID in Java.
    jdbc.sql("CREATE UNIQUE INDEX ON next_members(part)").update();
    jdbc.sql("ANALYZE next_members").update();
    var payload = json.writeValueAsString(manifest);
    if (!complete(plant))
      throw new IllegalStateException("Incomplete scene projection for " + plant);
    if (!unchanged(plant, revision, payload)) replace(manifest, payload);
    // A migration can rebuild multiple plants in the same transaction.
    jdbc.sql("DROP TABLE next_nodes, next_members, next_summaries").update();
  }

  /** Consume each advertised descriptor exactly once, in parent-first order. */
  private static List<Node> validate(
      UUID plant,
      long revision,
      List<Descriptor> roots,
      List<Chunk> chunks,
      Map<UUID, Bounds> boxes) {
    var pending = new HashMap<UUID, Pending>();
    var nodes = new ArrayList<Node>(chunks.size());
    var seen = new HashSet<UUID>();
    int members = 0;
    for (var root : roots) {
      if (pending.put(root.id(), new Pending(null, root)) != null)
        throw new IllegalStateException("Duplicate root chunk " + root.id());
    }
    for (var chunk : chunks) {
      var descriptor = chunk.chunk();
      var id = descriptor.id();
      var expected = pending.remove(id);
      if (expected == null
          || !expected.descriptor().equals(descriptor)
          || !seen.add(id)
          || !plant.equals(chunk.plantId())
          || revision != chunk.sceneRevision()
          || descriptor.instanceCount() != chunk.instances().size())
        throw new IllegalStateException("Invalid scene chunk " + id);
      nodes.add(new Node(id, expected.parent(), chunk));
      for (var child : chunk.children()) {
        if (seen.contains(child.id()) || pending.put(child.id(), new Pending(id, child)) != null)
          throw new IllegalStateException("Duplicate child chunk " + child.id());
      }
      for (var part : chunk.instances()) {
        members++;
        if (boxes.get(part.id()) == null)
          throw new IllegalStateException("Unbounded member " + part.id());
      }
    }
    if (nodes.isEmpty() || !pending.isEmpty() || members != boxes.size())
      throw new IllegalStateException("Missing chunks or scene members");
    return nodes;
  }

  /**
   * Bounded JSON batches avoid one round trip per instance and a single plant-sized JSON object.
   */
  private void write(List<Node> nodes, List<Assembly> assemblies, Map<UUID, Bounds> boxes) {
    for (int i = 0; i < assemblies.size(); i += 1024) {
      jdbc.sql(
              """
              INSERT INTO next_summaries
              SELECT id,"directChildCount","descendantAssemblyCount","descendantPartCount","worldMatrix",bounds
              FROM jsonb_to_recordset(?::jsonb) AS a(id uuid,"directChildCount" integer,
                "descendantAssemblyCount" integer,"descendantPartCount" integer,"worldMatrix" jsonb,bounds jsonb)
              """)
          .param(
              json.writeValueAsString(assemblies.subList(i, Math.min(i + 1024, assemblies.size()))))
          .update();
    }
    for (int i = 0; i < nodes.size(); i += 8) {
      var batch = nodes.subList(i, Math.min(i + 8, nodes.size()));
      jdbc.sql(
              """
              INSERT INTO next_nodes SELECT * FROM jsonb_to_recordset(?::jsonb)
              AS n(id uuid,parent uuid,payload jsonb)
              """)
          .param(json.writeValueAsString(batch))
          .update();
      var members = new ArrayList<Member>();
      for (var n : batch) {
        int ordinal = 0;
        for (var part : n.payload().instances())
          members.add(new Member(n.id(), part.id(), ordinal++, boxes.get(part.id())));
      }
      if (!members.isEmpty())
        jdbc.sql(
                """
                INSERT INTO next_members SELECT m.*,? FROM jsonb_to_recordset(?::jsonb)
                AS m(chunk uuid,part uuid,ordinal integer,bounds jsonb)
                """)
            .params(memberBatches++, json.writeValueAsString(members))
            .update();
    }
  }

  // Both staged key sets are unique. Full joins catch omissions and cross-plant references.
  private boolean complete(UUID plant) {
    return jdbc.sql(
            """
            SELECT NOT EXISTS (
              SELECT FROM next_members n FULL JOIN (SELECT id FROM part_instance WHERE plant_id=?) p
                ON n.part=p.id WHERE n.part IS NULL OR p.id IS NULL
            ) AND NOT EXISTS (
              SELECT FROM next_summaries n FULL JOIN (SELECT id FROM assembly WHERE plant_id=?) a
                ON n.id=a.id WHERE n.id IS NULL OR a.id IS NULL
            )
            """)
        .params(plant, plant)
        .query(Boolean.class)
        .single();
  }

  // JSONB equality ignores object key order. Check the relational projections too, so a missing
  // member or summary is repaired even when every HTTP payload is byte-for-byte unchanged.
  private boolean unchanged(UUID plant, long revision, String payload) {
    return jdbc.sql(
            """
            SELECT EXISTS (
              SELECT FROM scene_manifest m JOIN plant p ON p.id=m.plant_id
              WHERE m.plant_id=:plant AND m.scene_revision=:revision AND m.payload=:payload::jsonb
                AND p.bounds=m.payload->'bounds'
            ) AND NOT EXISTS (
              SELECT FROM next_nodes n FULL JOIN (SELECT * FROM scene_chunk WHERE plant_id=:plant) c
                ON c.id=n.id
              WHERE c.scene_revision IS DISTINCT FROM :revision OR n.payload IS DISTINCT FROM c.payload
                OR n.parent IS DISTINCT FROM c.parent_chunk_id
                OR n.payload->'chunk'->'bounds' IS DISTINCT FROM c.bounds
                OR (n.payload->'chunk'->>'geometricErrorM')::float8 IS DISTINCT FROM c.geometric_error
            ) AND NOT EXISTS (
              SELECT FROM next_members n FULL JOIN (SELECT * FROM scene_chunk_member WHERE plant_id=:plant) m
                ON n.chunk=m.chunk_id AND n.part=m.part_instance_id
              WHERE (n.ordinal,n.bounds) IS DISTINCT FROM (m.sort_order,m.bounds)
            ) AND NOT EXISTS (
              SELECT FROM next_summaries n FULL JOIN (
                SELECT s.*,a.bounds AS actual FROM assembly_summary s JOIN assembly a ON a.id=s.assembly_id
                WHERE a.plant_id=:plant
              ) s ON n.id=s.assembly_id
              WHERE s.scene_revision IS DISTINCT FROM :revision OR n.bounds IS DISTINCT FROM s.actual
                OR (n.children,n.assemblies,n.parts,n.matrix,n.bounds) IS DISTINCT FROM
                  (s.direct_child_count,s.descendant_assembly_count,s.descendant_part_count,s.world_matrix,s.bounds)
            )
            """)
        .param("plant", plant)
        .param("revision", revision)
        .param("payload", payload)
        .query(Boolean.class)
        .single();
  }

  private void replace(Manifest manifest, String payload) {
    UUID plant = manifest.plantId();
    long revision = manifest.sceneRevision();
    int manifests = jdbc.sql("DELETE FROM scene_manifest WHERE plant_id=?").param(plant).update();
    int summaries =
        jdbc.sql(
                """
                DELETE FROM assembly_summary s USING assembly a WHERE s.assembly_id=a.id AND a.plant_id=?
                """)
            .param(plant)
            .update();
    // Bounds are set on first publication. They survive loss of all scene tables.
    // Reusing that revision could combine old browser data with repaired projections.
    if (manifests > 0
        || summaries > 0
        || revision > 1
        || jdbc.sql("SELECT bounds IS NOT NULL FROM plant WHERE id=?")
            .param(plant)
            .query(Boolean.class)
            .single()) revision = Math.incrementExact(revision);
    jdbc.sql(
            """
            INSERT INTO scene_manifest(plant_id,scene_revision,payload)
            VALUES(?,?,jsonb_set(?::jsonb,'{sceneRevision}',to_jsonb(?::bigint)))
            """)
        .params(plant, revision, payload, revision)
        .update();
    jdbc.sql(
            """
            INSERT INTO scene_chunk(id,plant_id,scene_revision,parent_chunk_id,assembly_id,bounds,
              geometric_error,level,instance_count,payload)
            SELECT id,?,?,parent,(d->>'assemblyId')::uuid,d->'bounds',(d->>'geometricErrorM')::float8,
              d->>'level',(d->>'instanceCount')::int,jsonb_set(payload,'{sceneRevision}',to_jsonb(?::bigint))
            FROM (SELECT *,payload->'chunk' AS d FROM next_nodes) n
            """)
        .params(plant, revision, revision)
        .update();
    // Bound the pending foreign key checks in each INSERT to one staged member batch.
    jdbc.sql("CREATE INDEX ON next_members(batch)").update();
    for (int batch = 0; batch < memberBatches; batch++) {
      jdbc.sql(
              """
              INSERT INTO scene_chunk_member(plant_id,chunk_id,part_instance_id,sort_order,bounds)
              SELECT ?,chunk,part,ordinal,bounds FROM next_members WHERE batch=?
              """)
          .params(plant, batch)
          .update();
    }
    jdbc.sql(
            """
            INSERT INTO assembly_summary(assembly_id,scene_revision,direct_child_count,
              descendant_assembly_count,descendant_part_count,world_matrix,bounds)
            SELECT id,?,children,assemblies,parts,matrix,bounds FROM next_summaries
            """)
        .param(revision)
        .update();
    jdbc.sql(
            """
            UPDATE assembly a SET bounds=s.bounds FROM next_summaries s
            WHERE a.id=s.id AND a.plant_id=? AND a.bounds IS DISTINCT FROM s.bounds
            """)
        .param(plant)
        .update();
    int changed =
        jdbc.sql(
                """
                UPDATE plant SET scene_revision=?,bounds=?::jsonb,updated_at=now() WHERE id=? AND scene_revision=?
                """)
            .params(
                revision,
                json.writeValueAsString(manifest.bounds()),
                plant,
                manifest.sceneRevision())
            .update();
    if (changed != 1) throw new IllegalStateException("Stale scene revision for " + plant);
  }
}
