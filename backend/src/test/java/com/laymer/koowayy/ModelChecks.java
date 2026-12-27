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
import java.util.UUID;
import java.util.zip.GZIPInputStream;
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
    var response = verifyContentRegistration(api, browser, request);
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("Content-Type")).contains("model/gltf-binary");
    assertThat(response.headers().firstValue("Cache-Control").orElseThrow())
        .contains("no-store", "private");
    assertThat(response.headers().firstValueAsLong("Content-Length")).hasValue(expected.length);
    assertThat(response.body()).isEqualTo(expected);
    var smaller = HttpRequest.newBuilder(request, (name, value) -> true);
    var compressed =
        browser.send(
            smaller.header("Accept-Encoding", "gzip").build(),
            HttpResponse.BodyHandlers.ofInputStream());
    assertThat(compressed.headers().firstValue("Content-Encoding")).hasValue("gzip");
    try (var body = new GZIPInputStream(compressed.body())) {
      assertThat(body.readAllBytes()).isEqualTo(expected);
    }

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
    var head =
        HttpRequest.newBuilder(request, (name, value) -> true)
            .method("HEAD", HttpRequest.BodyPublishers.noBody())
            .build();
    try {
      for (String status : new String[] {"PENDING", "REJECTED"}) {
        setStatus(status);
        assertThat(models.provenance(TestModel.ID).orElseThrow().approvalStatus())
            .isEqualTo(status);
        for (var attempt : new HttpRequest[] {request, head}) {
          var denied = browser.send(attempt, HttpResponse.BodyHandlers.ofByteArray());
          assertThat(denied.statusCode()).as("%s %s", status, attempt.method()).isEqualTo(404);
          assertThat(denied.headers().firstValue("Content-Type").orElseThrow())
              .startsWith("application/problem+json");
          if (attempt == head) assertThat(denied.body()).isEmpty();
        }
      }
    } finally {
      setStatus("APPROVED");
    }
    var restored = browser.send(request, HttpResponse.BodyHandlers.ofByteArray());
    assertThat(restored.statusCode()).isEqualTo(200);
    assertThat(restored.body()).isEqualTo(expected);
  }

  /** A digest identifies cached bytes, but does not prove that the requested ID has content. */
  private HttpResponse<byte[]> verifyContentRegistration(
      URI api, HttpClient browser, HttpRequest registered) throws Exception {
    UUID other = UUID.randomUUID();
    jdbc.sql(
            """
            INSERT INTO model_asset (id, storage_key, original_filename, source_url, author,
              licence_id, licence_url, original_sha256, processed_sha256, file_size_bytes,
              triangle_count, length_mm, width_mm, height_mm, approval_status)
            SELECT ?, 'copy.glb', original_filename, source_url, author, licence_id, licence_url,
              original_sha256, processed_sha256, file_size_bytes, triangle_count, length_mm,
              width_mm, height_mm, approval_status
            FROM model_asset WHERE id = ?
            """)
        .params(other, TestModel.ID)
        .update();
    try {
      var missing = HttpRequest.newBuilder(api.resolve("models/" + other)).build();
      var bytes = HttpResponse.BodyHandlers.ofByteArray();
      assertThat(browser.send(missing, bytes).statusCode())
          .as("before loading content")
          .isEqualTo(404);
      var response = browser.send(registered, bytes);
      assertThat(browser.send(missing, bytes).statusCode())
          .as("after loading content")
          .isEqualTo(404);
      return response;
    } finally {
      jdbc.sql("DELETE FROM model_asset WHERE id = ?").param(other).update();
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
