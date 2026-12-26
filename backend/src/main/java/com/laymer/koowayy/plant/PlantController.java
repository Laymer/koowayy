package com.laymer.koowayy.plant;

import com.laymer.koowayy.plant.PlantQueries.Assembly;
import com.laymer.koowayy.plant.PlantQueries.Part;
import com.laymer.koowayy.plant.PlantQueries.Plant;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/plants")
class PlantController {
  private final PlantQueries queries;

  PlantController(PlantQueries queries) {
    this.queries = queries;
  }

  @GetMapping
  List<Plant> plants() {
    return queries.plants();
  }

  @GetMapping("/{id}")
  Plant plant(@PathVariable UUID id) {
    return queries.plant(id);
  }

  @GetMapping("/{id}/assemblies")
  List<Assembly> assemblies(@PathVariable UUID id, @RequestParam(required = false) UUID parentId) {
    return queries.assemblies(id, parentId);
  }

  @GetMapping("/{id}/assemblies/{assemblyId}")
  Assembly assembly(@PathVariable UUID id, @PathVariable UUID assemblyId) {
    return queries.assembly(id, assemblyId);
  }

  @GetMapping("/{id}/parts/{partId}")
  Part part(@PathVariable UUID id, @PathVariable UUID partId) {
    return queries.part(id, partId);
  }
}
