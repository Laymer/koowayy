package com.laymer.koowayy.scene;

import com.laymer.koowayy.scene.SceneBuilder.Chunk;
import com.laymer.koowayy.scene.SceneBuilder.Manifest;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

record SceneStore(JdbcClient jdbc, JsonMapper json) {
  void publish(Manifest manifest, Chunk chunk, Map<UUID, Bounds> boxes) {
    UUID plant = manifest.plantId();
    var descriptor = chunk.chunk();
    String manifestJson = json.writeValueAsString(manifest);
    String chunkJson = json.writeValueAsString(chunk);

    // PostgreSQL JSON equality ignores key order. Preserve the revision across unchanged restarts.
    var unchanged =
        jdbc.sql(
                """
                SELECT m.payload=?::jsonb AND c.payload=?::jsonb
                FROM scene_manifest m JOIN scene_chunk c USING(plant_id,scene_revision)
                WHERE m.plant_id=? AND m.scene_revision=? AND c.id=?
                """)
            .params(manifestJson, chunkJson, plant, manifest.sceneRevision(), descriptor.id())
            .query(Boolean.class)
            .optional();
    if (unchanged.orElse(false)) return;

    long revision = manifest.sceneRevision();
    int replaced = jdbc.sql("DELETE FROM scene_manifest WHERE plant_id=?").param(plant).update();
    if (replaced > 0) revision = Math.incrementExact(revision);
    jdbc.sql(
            """
            DELETE FROM assembly_summary s USING assembly a WHERE s.assembly_id=a.id AND a.plant_id=?
            """)
        .param(plant)
        .update();
    jdbc.sql(
            """
            INSERT INTO scene_manifest(plant_id,scene_revision,payload)
            VALUES(?,?,jsonb_set(?::jsonb,'{sceneRevision}',to_jsonb(?::bigint)))
            """)
        .params(plant, revision, manifestJson, revision)
        .update();
    jdbc.sql(
            """
            INSERT INTO scene_chunk(id,plant_id,scene_revision,assembly_id,bounds,geometric_error,level,instance_count,payload)
            VALUES(?,?,?,?,?::jsonb,?,?,?,jsonb_set(?::jsonb,'{sceneRevision}',to_jsonb(?::bigint)))
            """)
        .params(
            descriptor.id(),
            plant,
            revision,
            descriptor.assemblyId(),
            json.writeValueAsString(descriptor.bounds()),
            descriptor.geometricErrorM(),
            descriptor.level(),
            descriptor.instanceCount(),
            chunkJson,
            revision)
        .update();
    for (var a : chunk.assemblies()) {
      jdbc.sql(
              """
              INSERT INTO assembly_summary(assembly_id,scene_revision,direct_child_count,
                  descendant_assembly_count,descendant_part_count,world_matrix,bounds)
              VALUES(?,?,?,?,?,?::jsonb,?::jsonb)
              """)
          .params(
              a.id(),
              revision,
              a.directChildCount(),
              a.descendantAssemblyCount(),
              a.descendantPartCount(),
              json.writeValueAsString(a.worldMatrix()),
              json.writeValueAsString(a.bounds()))
          .update();
    }
    jdbc.sql(
            """
            UPDATE assembly a SET bounds=s.bounds FROM assembly_summary s
            WHERE a.id=s.assembly_id AND a.plant_id=? AND s.scene_revision=? AND a.bounds IS DISTINCT FROM s.bounds
            """)
        .params(plant, revision)
        .update();
    int order = 0;
    for (var instance : chunk.instances()) {
      jdbc.sql(
              """
              INSERT INTO scene_chunk_member(plant_id,chunk_id,part_instance_id,sort_order,bounds)
              VALUES(?,?,?,?,?::jsonb)
              """)
          .params(
              plant,
              descriptor.id(),
              instance.id(),
              order++,
              json.writeValueAsString(boxes.get(instance.id())))
          .update();
    }
    jdbc.sql("UPDATE plant SET scene_revision=?,bounds=?::jsonb,updated_at=now() WHERE id=?")
        .params(revision, json.writeValueAsString(manifest.bounds()), plant)
        .update();
  }
}
