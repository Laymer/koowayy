package com.laymer.koowayy.asset;

import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ModelController {
  private final ModelQueries models;

  ModelController(ModelQueries models) {
    this.models = models;
  }

  @GetMapping(value = "/api/v1/models/{assetId}", produces = "model/gltf-binary")
  ResponseEntity<byte[]> model(@PathVariable UUID assetId) {
    byte[] content =
        models
            .approvedContent(assetId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore().cachePrivate())
        .contentLength(content.length)
        .body(content);
  }
}
