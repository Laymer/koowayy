package com.laymer.koowayy.scene;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/plants/{id}")
class SceneController {
  private final SceneQueries queries;

  SceneController(SceneQueries queries) {
    this.queries = queries;
  }

  @GetMapping("/scene")
  JsonNode manifest(@PathVariable UUID id) {
    return queries.manifest(id);
  }

  @GetMapping("/scene/chunks/{chunkId}")
  JsonNode chunk(@PathVariable UUID id, @PathVariable UUID chunkId, @RequestParam long revision) {
    if (revision < 1) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    return queries.chunk(id, chunkId, revision);
  }

  @GetMapping("/parts/{partId}/location")
  SceneQueries.Location location(@PathVariable UUID id, @PathVariable UUID partId) {
    return queries.location(id, partId);
  }
}
