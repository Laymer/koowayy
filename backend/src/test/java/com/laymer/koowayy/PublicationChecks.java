package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import com.laymer.koowayy.scene.SceneBuilder;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.node.ObjectNode;

/** Changes the published data of the running server, which keeps finished answers in memory. */
record PublicationChecks(DataSource source) {
  void verify(SceneChecks viewer) throws Exception {
    var jdbc = JdbcClient.create(source);
    var transaction = new TransactionTemplate(new JdbcTransactionManager(source));
    var plant = UUID.fromString(viewer.get("plants", 200).at("/0/id").asString());
    String path = "plants/" + plant;
    var scene = viewer.get(path + "/scene", 200);
    int revision = scene.get("sceneRevision").asInt();
    String chunkPath = path + "/scene/chunks/" + scene.at("/rootChunks/0/id").asString();
    var chunk = viewer.get(chunkPath + "?revision=" + revision, 200);

    String batch =
        path
            + "/scene/chunks?revision="
            + revision
            + "&chunkId="
            + scene.at("/rootChunks/0/id").asString();
    assertThat(viewer.get(batch, 200).get(0)).isEqualTo(chunk);
    // A database that was set up again starts with the same revision numbers.
    transaction.executeWithoutResult(tx -> {
      for (String table : new String[] {"scene_manifest", "scene_chunk"}) {
        jdbc.sql(
                "UPDATE "
                    + table
                    + " SET payload = jsonb_set(payload, '{materials,0,name}', '\"Other\"') WHERE plant_id = ?")
            .param(plant)
            .update();
      }
      jdbc.sql("UPDATE plant SET updated_at = clock_timestamp() WHERE id = ?")
          .param(plant)
          .update();
    });
    for (String changed : new String[] {path + "/scene", chunkPath + "?revision=" + revision}) {
      assertThat(viewer.get(changed, 200).at("/materials/0/name").asString()).isEqualTo("Other");
    }

    assertThat(viewer.get(batch, 200).at("/0/materials/0/name").asString()).isEqualTo("Other");
    // Publishing the correct data again gives it the next revision.
    transaction.executeWithoutResult(tx -> new SceneBuilder(jdbc).rebuild(plant));
    ((ObjectNode) scene).put("sceneRevision", revision + 1);
    ((ObjectNode) chunk).put("sceneRevision", revision + 1);
    viewer.get(chunkPath + "?revision=" + revision, 409);
    viewer.get(batch, 409);
    assertThat(viewer.get(path + "/scene", 200)).isEqualTo(scene);
    assertThat(viewer.get(chunkPath + "?revision=" + (revision + 1), 200)).isEqualTo(chunk);

    // Counts come from the same publication. Wrong ones are never shown.
    var assemblies = viewer.get(path + "/assemblies", 200);
    jdbc.sql("DELETE FROM assembly_summary").update();
    for (String counted : new String[] {"plants", path, path + "/assemblies"}) {
      viewer.get(counted, 503);
    }
    transaction.executeWithoutResult(tx -> new SceneBuilder(jdbc).rebuild(plant));
    assertThat(viewer.get(path + "/assemblies", 200)).isEqualTo(assemblies);
  }
}
