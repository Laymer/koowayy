package com.laymer.koowayy.asset;

import com.laymer.koowayy.delivery.CompressedAnswers;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ModelQueries {
  private final CompressedAnswers answers = new CompressedAnswers(16L << 20);
  private final JdbcClient jdbc;

  public ModelQueries(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public record Provenance(
      UUID id,
      String originalFilename,
      String sourceUrl,
      LocalDate acquiredOn,
      String author,
      String licenceId,
      String licenceUrl,
      String originalSha256,
      String processedSha256,
      long fileSizeBytes,
      long triangleCount,
      String normalization,
      String processingHistory,
      String approvalStatus) {}

  /** Internal audit lookup includes rejected models and does not read the binary. */
  public Optional<Provenance> provenance(UUID id) {
    return jdbc.sql(
            """
            SELECT id, original_filename, source_url, acquired_on, author, licence_id, licence_url,
                   original_sha256, processed_sha256, file_size_bytes, triangle_count,
                   normalization::text, processing_history::text, approval_status
            FROM model_asset WHERE id = ? AND asset_kind = 'MODEL'
            """)
        .param(id)
        .query(Provenance.class)
        .optional();
  }

  /** The compressed model file. */
  Optional<byte[]> approvedContent(UUID id) {
    // V6 verifies length and digest before storing immutable bytes.
    // Approval alone does not register bytes. Check both for this ID even on a digest cache hit.
    return jdbc.sql(
            """
            SELECT a.processed_sha256 FROM model_asset a
            JOIN model_content c ON c.asset_id = a.id
            WHERE a.approved_model_id = ?
            """)
        .param(id)
        .query(String.class)
        .optional()
        .map(digest -> answers.get(digest, () -> readContent(id)));
  }

  private byte[] readContent(UUID id) {
    return jdbc.sql("SELECT content FROM model_content WHERE asset_id = ?")
        .param(id)
        .query((row, index) -> row.getBytes("content"))
        .single();
  }
}
