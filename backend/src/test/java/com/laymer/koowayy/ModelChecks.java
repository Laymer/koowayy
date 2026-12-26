package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.asset.ModelQueries;
import com.laymer.koowayy.asset.TestModel;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.MessageDigest;
import java.sql.SQLException;
import java.time.Duration;
import java.util.HexFormat;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

record ModelChecks(JdbcClient jdbc, ModelQueries models, byte[] expected) {
  void verify(URI api, HttpClient browser) throws Exception {
    var provenance = models.provenance(TestModel.ID).orElseThrow();
    assertThat(provenance.author()).isEqualTo("Koowayy tests");
    assertThat(provenance.licenceId()).isEqualTo("CC0-1.0");
    assertThat(provenance.acquiredOn()).isNotNull();
    assertThat(provenance.approvalStatus()).isEqualTo("APPROVED");
    assertThat(provenance.processedSha256())
        .isEqualTo(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(expected)));

    var request =
        HttpRequest.newBuilder(api.resolve("models/" + TestModel.ID))
            .timeout(Duration.ofSeconds(10))
            .build();
    var response = browser.send(request, HttpResponse.BodyHandlers.ofByteArray());
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("Content-Type")).contains("model/gltf-binary");
    assertThat(response.headers().firstValue("Cache-Control").orElseThrow()).contains("no-store");
    assertThat(response.headers().firstValueAsLong("Content-Length")).hasValue(expected.length);
    assertThat(response.body()).isEqualTo(expected);

    for (String command :
        new String[] {
          "UPDATE model_content SET content = ''::bytea WHERE asset_id = ?",
          "DELETE FROM model_content WHERE asset_id = ?",
          "UPDATE model_asset SET author = 'Changed' WHERE id = ?"
        }) {
      var failure =
          assertThrows(
              DataIntegrityViolationException.class,
              () -> jdbc.sql(command).param(TestModel.ID).update());
      assertThat(((SQLException) failure.getMostSpecificCause()).getSQLState()).isEqualTo("23514");
    }

    // The test database uses one owner account. Revoke approval without restarting the web app.
    setStatus("REJECTED");
    try {
      assertThat(models.provenance(TestModel.ID).orElseThrow().approvalStatus())
          .isEqualTo("REJECTED");
      var denied = browser.send(request, HttpResponse.BodyHandlers.ofByteArray());
      assertThat(denied.statusCode()).isEqualTo(404);
      assertThat(denied.headers().firstValue("Content-Type").orElseThrow())
          .startsWith("application/problem+json");
    } finally {
      setStatus("APPROVED");
    }
  }

  private void setStatus(String status) {
    assertThat(
            jdbc.sql("UPDATE model_asset SET approval_status = ? WHERE id = ?")
                .params(status, TestModel.ID)
                .update())
        .isOne();
  }
}
