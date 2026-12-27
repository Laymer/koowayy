package com.laymer.koowayy.asset;

import com.laymer.koowayy.delivery.CompressedAnswers;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ModelController {
  private final ModelQueries models;

  ModelController(ModelQueries models) {
    this.models = models;
  }

  @GetMapping(value = "/api/v1/models/{assetId}", produces = "model/gltf-binary")
  ResponseEntity<byte[]> model(
      @PathVariable UUID assetId,
      @RequestHeader(name = HttpHeaders.ACCEPT_ENCODING, defaultValue = "") String encodings) {
    byte[] content =
        models
            .approvedContent(assetId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    return CompressedAnswers.send(
        content,
        encodings,
        ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()));
  }
}
