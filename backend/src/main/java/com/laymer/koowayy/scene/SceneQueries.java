package com.laymer.koowayy.scene;

import com.laymer.koowayy.delivery.CompressedAnswers;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Repository
class SceneQueries {
  record AssemblyRef(UUID id, String code, String name) {}

  record Location(UUID plantId, UUID partId, List<AssemblyRef> assemblyPath, Bounds bounds) {}

  /** A database that was set up again can repeat a revision, but not its time. */
  private record Publication(long revision, OffsetDateTime time) {}

  private record ManifestKey(UUID plant, Publication current) {}

  private record ChunkKey(UUID plant, Publication current, UUID chunk, long revision) {}

  // All facilities share a 32 MiB LRU cache for compressed manifests and chunks.
  private final CompressedAnswers answers = new CompressedAnswers(32L << 20);
  private final JdbcClient jdbc;
  private final ObjectMapper json;

  SceneQueries(JdbcClient jdbc, ObjectMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  /** The manifest as compressed JSON. */
  byte[] manifest(UUID plant) {
    return answers.get(new ManifestKey(plant, current(plant)), () -> readManifest(plant));
  }

  /** The chunk as compressed JSON. */
  byte[] chunk(UUID plant, UUID chunk, long revision) {
    return answers.get(
        new ChunkKey(plant, current(plant), chunk, revision),
        () -> readChunk(plant, chunk, revision));
  }

  /** Every request asks for this, so that a new publication takes effect at once. */
  private Publication current(UUID plant) {
    return jdbc.sql("SELECT scene_revision, updated_at FROM plant WHERE id = ?")
        .param(plant)
        .query((row, index) ->
            new Publication(
                row.getLong("scene_revision"), row.getObject("updated_at", OffsetDateTime.class)))
        .optional()
        .orElseThrow(SceneQueries::notFound);
  }

  private byte[] readManifest(UUID plant) {
    return jdbc.sql(
            """
            SELECT m.payload FROM plant p
            JOIN scene_manifest m ON m.plant_id = p.id AND m.scene_revision = p.scene_revision
            WHERE p.id = ?
            """)
        .param(plant)
        .query((row, index) -> compact(row.getString("payload")))
        .optional()
        .orElseThrow(SceneQueries::notFound);
  }

  private byte[] readChunk(UUID plant, UUID chunk, long revision) {
    // Check revision and fetch in one snapshot. A stale request still gets 409 if the
    // requested chunk was removed entirely during the rebuild.
    return jdbc.sql(
            """
            SELECT p.scene_revision, c.payload FROM plant p
            LEFT JOIN scene_chunk c ON c.plant_id = p.id AND c.scene_revision = p.scene_revision
                AND c.id = ? AND c.scene_revision = ?
            WHERE p.id = ?
            """)
        .params(chunk, revision, plant)
        .query((row, index) -> {
          if (row.getLong("scene_revision") != revision) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
          }
          String payload = row.getString("payload");
          if (payload == null) {
            throw notFound();
          }
          return compact(payload);
        })
        .optional()
        .orElseThrow(SceneQueries::notFound);
  }

  /** PostgreSQL puts a space after every colon and comma. */
  private byte[] compact(String payload) {
    return json.writeValueAsBytes(json.readTree(payload));
  }

  Location location(UUID plant, UUID part) {
    // Additive chunks own each part once. Resolve bounds only on the current revision.
    return jdbc.sql(
            """
            WITH RECURSIVE target AS (
              SELECT i.parent_assembly_id, m.bounds
              FROM part_instance i
              JOIN plant p ON i.plant_id = p.id
              JOIN scene_chunk_member m ON m.plant_id = p.id AND m.part_instance_id = i.id
              JOIN scene_chunk c ON c.id = m.chunk_id
                  AND c.plant_id = p.id AND c.scene_revision = p.scene_revision
              WHERE p.id = :plant AND i.id = :part
              ORDER BY c.level DESC, c.id LIMIT 1
            ), ancestors AS (
              SELECT a.id, a.code, a.name, a.parent_assembly_id, 0 AS depth
              FROM target t JOIN assembly a ON a.id = t.parent_assembly_id AND a.plant_id = :plant
              UNION ALL
              SELECT a.id, a.code, a.name, a.parent_assembly_id, child.depth + 1
              FROM ancestors child
              JOIN assembly a ON a.id = child.parent_assembly_id AND a.plant_id = :plant
            )
            SELECT a.id, a.code, a.name, t.bounds
            FROM ancestors a CROSS JOIN target t ORDER BY a.depth DESC
            """)
        .param("plant", plant)
        .param("part", part)
        .query(rows -> {
          if (!rows.next()) {
            throw notFound();
          }
          var bounds = json.readValue(rows.getString("bounds"), Bounds.class);
          var path = new ArrayList<AssemblyRef>();
          do {
            path.add(
                new AssemblyRef(
                    rows.getObject("id", UUID.class),
                    rows.getString("code"),
                    rows.getString("name")));
          } while (rows.next());
          return new Location(plant, part, path, bounds);
        });
  }

  private static ResponseStatusException notFound() {
    return new ResponseStatusException(HttpStatus.NOT_FOUND);
  }
}
