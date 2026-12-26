package com.laymer.koowayy.catalogue;

import com.laymer.koowayy.catalogue.CatalogueQueries.Category;
import com.laymer.koowayy.catalogue.CatalogueQueries.Material;
import com.laymer.koowayy.catalogue.CatalogueQueries.Occurrence;
import com.laymer.koowayy.catalogue.CatalogueQueries.Page;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/catalogue")
class CatalogueController {
  private final CatalogueQueries queries;
  private final MeterRegistry meters;

  CatalogueController(CatalogueQueries queries, MeterRegistry meters) {
    this.meters = meters;
    this.queries = queries;
  }

  @GetMapping("/categories")
  List<Category> categories() {
    return meters
        .timer("koowayy.query", "area", "catalogue", "operation", "categories")
        .record(() -> queries.categories());
  }

  @GetMapping("/materials")
  List<Material> materials() {
    return meters
        .timer("koowayy.query", "area", "catalogue", "operation", "materials")
        .record(() -> queries.materials());
  }

  @GetMapping("/definitions")
  Page<Definition> definitions(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(required = false) UUID categoryId,
      @RequestParam(required = false) UUID materialId,
      @RequestParam(defaultValue = "name") String sort,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "25") int size) {
    checkPage(page, size);
    if (q.codePointCount(0, q.length()) > 200 || q.indexOf(0) >= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    return meters
        .timer("koowayy.query", "area", "catalogue", "operation", "definitions")
        .record(() -> queries.definitions(q, categoryId, materialId, sort, page, size));
  }

  @GetMapping("/definitions/{id}")
  Definition definition(@PathVariable UUID id) {
    return meters
        .timer("koowayy.query", "area", "catalogue", "operation", "definition")
        .record(() -> queries.definition(id));
  }

  @GetMapping("/definitions/{id}/instances")
  Page<Occurrence> occurrences(
      @PathVariable UUID id,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "25") int size) {
    checkPage(page, size);
    return meters
        .timer("koowayy.query", "area", "catalogue", "operation", "occurrences")
        .record(() -> queries.occurrences(id, page, size));
  }

  private static void checkPage(int page, int size) {
    if (page < 0 || size < 1 || size > 100) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
  }
}
