package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashSet;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

record CatalogueChecks(URI api, ObjectMapper json, HttpClient browser) {
  void verify() throws Exception {
    var plant = get("plants").get(0);
    String path = "plants/" + plant.get("id").asString();
    assertThat(get(path)).isEqualTo(plant);
    assertThat(plant.get("partCount").asInt()).isEqualTo(35);
    assertThat(plant.get("assemblyCount").asInt()).isEqualTo(2);
    var root = get(path + "/assemblies").get(0);
    assertThat(root.get("directChildCount").asInt()).isOne();
    var joint = get(path + "/assemblies?parentId=" + root.get("id").asString()).get(0);
    assertThat(joint.get("descendantPartCount").asInt()).isEqualTo(35);
    assertThat(get(path + "/assemblies/" + joint.get("id").asString())).isEqualTo(joint);
    assertThat(get(path + "/assemblies?parentId=" + joint.get("id").asString()).size()).isZero();
    for (String missing :
        new String[] {
          path + "/assemblies?parentId=" + UUID.randomUUID(),
          path + "/assemblies/" + UUID.randomUUID(),
          path + "/parts/" + UUID.randomUUID(),
          "plants/" + UUID.randomUUID() + "/assemblies"
        }) {
      response(missing, 404);
    }
    assertThat(get("catalogue/categories").size()).isPositive();
    var finishes = new HashSet<String>();
    for (var material : get("catalogue/materials")) {
      assertThat(material.get("baseColour").asString()).matches("#[A-Fa-f0-9]{6}");
      assertThat(material.get("metalness").asDouble()).isBetween(0.0, 1.0);
      assertThat(material.get("roughness").asDouble()).isBetween(0.0, 1.0);
      assertThat(material.get("description").asString()).isNotBlank();
      assertThat(finishes.add(material.get("code").asString())).isTrue();
    }
    assertThat(finishes)
        .contains("STEEL", "EPDM", "ZINC", "SS316L", "CONCRETE", "PUMP", "SUPPLY", "RETURN");

    String definitions = "catalogue/definitions";
    var bolt = get(definitions + "?q=hb-m16").get("items").get(0);
    String id = bolt.get("id").asString();
    assertThat(get(definitions + "/" + id)).isEqualTo(bolt);
    assertThat(bolt.at("/geometry/generator").asString()).isEqualTo("hex-bolt");
    String filters =
        "&categoryId="
            + bolt.get("categoryId").asString()
            + "&materialId="
            + bolt.get("materialId").asString();
    assertThat(get(definitions + "?q=bolt&sort=code" + filters).get("totalElements").asInt())
        .isOne();
    assertThat(get(definitions + "?q=%25").get("totalElements").asInt()).isZero();
    for (String invalid :
        new String[] {
          "?size=0", "?size=101", "?page=-1", "?sort=invalid", "?q=" + "a".repeat(201)
        }) {
      response(definitions + invalid, 400);
    }
    get(definitions + "?q=" + "a".repeat(200));
    response(definitions + "/" + UUID.randomUUID(), 404);

    String occurrences = definitions + "/" + id + "/instances";
    var all = get(occurrences);
    assertThat(all.get("totalElements").asInt()).isEqualTo(8);
    for (int size : new int[] {1, 3, 4, 5, 8, 100}) {
      for (int page = 0; page <= 1 + 8 / size; page++) {
        var slice = get(occurrences + "?page=" + page + "&size=" + size);
        assertThat(slice.get("totalElements").asInt()).isEqualTo(8);
        var items = slice.get("items");
        int start = page * size;
        assertThat(items.size()).isEqualTo(Math.clamp(8 - start, 0, size));
        for (int j = 0; j < items.size(); j++)
          assertThat(items.get(j)).isEqualTo(all.get("items").get(start + j));
      }
    }
    var beyond = get(occurrences + "?page=2147483647&size=100");
    assertThat(beyond.get("totalElements").asInt()).isEqualTo(8);
    assertThat(beyond.get("items").isEmpty()).isTrue();
    var empty = get(definitions + "?q=hb-m16&page=1&size=1");
    assertThat(empty.get("totalElements").asInt()).isOne();
    assertThat(empty.get("items").isEmpty()).isTrue();
    response(definitions + "/" + UUID.randomUUID() + "/instances", 404);
    var unique = new HashSet<String>();
    boolean inherited = false;
    boolean zero = false;
    for (var instance : all.get("items")) {
      String instanceId = instance.get("id").asString();
      assertThat(unique.add(instanceId)).isTrue();
      assertThat(instance.get("plantName")).isEqualTo(plant.get("name"));
      assertThat(instance.get("parentAssemblyName")).isEqualTo(joint.get("name"));
      var part = get(path + "/parts/" + instanceId);
      assertThat(part.get("definition")).isEqualTo(bolt);
      var probability = part.get("failureProbability");
      assertThat(probability).isEqualTo(instance.get("failureProbability"));
      inherited |= probability.get("source").asString().equals("DEFINITION_DEFAULT");
      zero |=
          probability.get("source").asString().equals("INSTANCE_OVERRIDE")
              && probability.get("percent").asDouble() == 0;
      var p = part.get("position");
      assertThat(Math.abs(Math.hypot(p.get("x").asDouble(), p.get("z").asDouble()) - 0.09))
          .isLessThan(1e-10);
    }
    assertThat(unique).hasSize(8);
    assertThat(inherited && zero).isTrue();
  }

  private JsonNode get(String path) throws Exception {
    return response(path, 200);
  }

  private JsonNode response(String path, int status) throws Exception {
    var request = HttpRequest.newBuilder(api.resolve(path)).timeout(Duration.ofSeconds(10)).build();
    var response = browser.send(request, HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode()).as(path).isEqualTo(status);
    return json.readTree(response.body());
  }
}
