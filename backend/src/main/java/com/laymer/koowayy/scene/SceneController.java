package com.laymer.koowayy.scene;

import com.laymer.koowayy.delivery.CompressedAnswers;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/plants/{id}")
class SceneController {
  private final SceneQueries queries;
  private final MeterRegistry meters;

  SceneController(SceneQueries queries, MeterRegistry meters) {
    this.meters = meters;
    this.queries = queries;
  }

  @GetMapping("/scene")
  ResponseEntity<byte[]> manifest(
      @PathVariable UUID id,
      @RequestHeader(name = HttpHeaders.ACCEPT_ENCODING, defaultValue = "") String encodings) {
    return json(
        meters
            .timer("koowayy.query", "area", "scene", "operation", "manifest")
            .record(() -> queries.manifest(id)),
        encodings);
  }

  @GetMapping("/scene/chunks")
  ResponseEntity<byte[]> chunks(
      @PathVariable UUID id,
      @RequestParam List<UUID> chunkId,
      @RequestParam long revision,
      @RequestHeader(name = HttpHeaders.ACCEPT_ENCODING, defaultValue = "") String encodings) {
    if (revision < 1
        || chunkId.isEmpty()
        || chunkId.size() > 4
        || chunkId.contains(null)
        || new HashSet<>(chunkId).size() != chunkId.size()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    return json(
        meters
            .timer("koowayy.query", "area", "scene", "operation", "chunks")
            .record(() -> queries.chunks(id, chunkId, revision)),
        encodings);
  }

  @GetMapping("/scene/chunks/{chunkId}")
  ResponseEntity<byte[]> chunk(
      @PathVariable UUID id,
      @PathVariable UUID chunkId,
      @RequestParam long revision,
      @RequestHeader(name = HttpHeaders.ACCEPT_ENCODING, defaultValue = "") String encodings) {
    if (revision < 1) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    return json(
        meters
            .timer("koowayy.query", "area", "scene", "operation", "chunk")
            .record(() -> queries.chunk(id, chunkId, revision)),
        encodings);
  }

  private static ResponseEntity<byte[]> json(byte[] answer, String encodings) {
    return CompressedAnswers.send(
        answer, encodings, ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON));
  }

  @GetMapping("/parts/{partId}/location")
  SceneQueries.Location location(@PathVariable UUID id, @PathVariable UUID partId) {
    return meters
        .timer("koowayy.query", "area", "scene", "operation", "location")
        .record(() -> queries.location(id, partId));
  }
}
