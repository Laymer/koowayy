package com.laymer.koowayy.asset;

import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;

record ReviewedModel(Manifest manifest, String key, byte[] content) {
  record Manifest(
      UUID id,
      String approvalStatus,
      String originalFilename,
      String sourceUrl,
      String author,
      String licenceId,
      String licenceUrl,
      LocalDate acquiredOn,
      String originalSha256,
      String processedSha256,
      long triangleCount,
      BigDecimal lengthMm,
      BigDecimal widthMm,
      BigDecimal heightMm,
      JsonNode normalization,
      JsonNode processingHistory) {
    Manifest {
      if (!"APPROVED".equals(approvalStatus)
          || id == null
          || acquiredOn == null
          || author.isBlank()
          || licenceId.isBlank()
          || !originalFilename.matches("[^/\\\\]+")
          || originalFilename.isBlank()
          || !https(sourceUrl)
          || !https(licenceUrl)
          || !originalSha256.matches("[0-9a-f]{64}")
          || lengthMm.signum() <= 0
          || widthMm.signum() <= 0
          || heightMm.signum() <= 0
          || triangleCount <= 0
          || !"m".equals(normalization.path("units").asString(""))
          || !"Y".equals(normalization.path("upAxis").asString(""))
          || !processingHistory.isArray()
          || processingHistory.isEmpty()) {
        throw new IllegalArgumentException(
            "Expected an approved, normalized model with provenance");
      }
    }

    private static boolean https(String url) {
      URI uri = URI.create(url);
      return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
    }
  }

  void register(JdbcClient jdbc) {
    // Match every provenance field on repeat imports. A conflicting UUID or storage key
    // must fail instead of silently publishing a replacement or restoring revoked access.
    var m = manifest;
    var params =
        new Object[] {
          m.id(),
          key,
          m.originalFilename(),
          m.sourceUrl(),
          m.author(),
          m.licenceId(),
          m.licenceUrl(),
          m.acquiredOn(),
          m.originalSha256(),
          m.processedSha256(),
          content.length,
          m.triangleCount(),
          m.lengthMm(),
          m.widthMm(),
          m.heightMm(),
          m.normalization().toString(),
          m.processingHistory().toString()
        };
    String fields =
        """
        id, storage_key, original_filename, source_url, author, licence_id, licence_url,
        acquired_on, original_sha256, processed_sha256, file_size_bytes, triangle_count,
        length_mm, width_mm, height_mm, normalization, processing_history
        """;
    String values = "?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb";
    int added =
        jdbc.sql(
                "INSERT INTO model_asset ("
                    + fields
                    + ", approval_status) VALUES ("
                    + values
                    + ", 'APPROVED') ON CONFLICT (id) DO NOTHING")
            .params(params)
            .update();
    if (added == 0) {
      var matched =
          jdbc.sql(
                  "SELECT 1 FROM model_asset WHERE approved_model_id IS NOT NULL AND ("
                      + fields
                      + ") = ("
                      + values
                      + ")")
              .params(params)
              .query(Integer.class)
              .optional();
      if (matched.isEmpty())
        throw new IllegalStateException("Conflicting or revoked model " + m.id());
    }
    jdbc.sql("INSERT INTO model_content (asset_id, content) VALUES (?, ?) ON CONFLICT DO NOTHING")
        .params(m.id(), content)
        .update();
  }
}
