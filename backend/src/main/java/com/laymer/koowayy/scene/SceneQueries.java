package com.laymer.koowayy.scene;

import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Repository
class SceneQueries {
  record AssemblyRef(UUID id, String code, String name) {}

  record Location(UUID plantId, UUID partId, List<AssemblyRef> assemblyPath, Bounds bounds) {}

  private final JdbcClient jdbc;
  private final ObjectMapper json;

  SceneQueries(JdbcClient jdbc, ObjectMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  JsonNode manifest(UUID plant) {
    return jdbc.sql(
            """
            SELECT m.payload FROM plant p
            JOIN scene_manifest m ON m.plant_id = p.id AND m.scene_revision = p.scene_revision
            WHERE p.id = ?
            """)
        .param(plant)
        .query((row, index) -> json.readTree(row.getString("payload")))
        .optional()
        .orElseThrow(SceneQueries::notFound);
  }

  JsonNode chunk(UUID plant, UUID chunk, long revision) {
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
          return json.readTree(payload);
        })
        .optional()
        .orElseThrow(SceneQueries::notFound);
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
