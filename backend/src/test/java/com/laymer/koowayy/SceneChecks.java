package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.UUID;
import java.util.zip.GZIPInputStream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Follow the authenticated viewer's manifest, chunk and catalogue navigation requests. */
record SceneChecks(URI api, ObjectMapper json, HttpClient browser) {
  void verify() throws Exception {
    var plant = get("plants", 200).get(0);
    String path = "plants/" + plant.get("id").asString();
    var scene = get(path + "/scene", 200);
    long revision = plant.get("sceneRevision").asLong();
    assertThat(scene.get("plantId")).isEqualTo(plant.get("id"));
    assertThat(scene.get("sceneRevision").asLong()).isEqualTo(revision);
    assertThat(scene.at("/camera/verticalFovDegrees").asDouble()).isStrictlyBetween(0.0, 180.0);
    assertThat(scene.at("/camera/position")).isNotEqualTo(scene.at("/camera/target"));
    assertThat(scene.get("rootAssemblies").size()).isOne();
    var root = scene.at("/rootAssemblies/0");
    assertThat(root.get("code").asString()).isEqualTo("SYS-100");
    assertThat(root.get("descendantPartCount").asInt()).isEqualTo(35);
    assertThat(root.get("directChildCount").asInt()).isOne();
    assertThat(root.get("descendantAssemblyCount").asInt()).isOne();
    assertThat(root.at("/worldMatrix/12").asDouble()).isEqualTo(1.0);
    assertThat(scene.get("proxies").size()).isOne();
    assertThat(scene.at("/proxies/0/assemblyId")).isEqualTo(root.get("id"));
    var materialIds = new HashSet<String>();
    for (var material : scene.get("materials")) {
      materialIds.add(material.get("id").asString());
    }
    assertThat(materialIds).contains(scene.at("/proxies/0/materialId").asString());
    assertThat(scene.get("rootChunks").size()).isOne();
    var descriptor = scene.at("/rootChunks/0");
    assertThat(descriptor.get("level").asString()).isEqualTo("L3");
    assertThat(descriptor.get("instanceCount").asInt()).isEqualTo(35);
    for (var node : new JsonNode[] {plant, scene, root, descriptor}) {
      checkJointBounds(node.get("bounds"));
    }

    String chunks = path + "/scene/chunks/";
    String chunkPath = chunks + descriptor.get("id").asString();
    String query = "?revision=" + revision;
    var chunk = get(chunkPath + query, 200);
    String batch = path + "/scene/chunks?revision=";
    String member = "&chunkId=" + descriptor.get("id").asString();
    var single = get(batch + revision + member, 200);
    assertThat(single.size()).isOne();
    assertThat(single.get(0)).isEqualTo(chunk);
    assertThat(compressed(batch + revision + member)).isEqualTo(single);
    get(batch + "0" + member, 400);
    get(batch + revision, 400);
    get(batch + revision + "&chunkId=", 400);
    get(batch + revision + member + "&chunkId=", 400);
    get(batch + revision + member + "&chunkId=wrong", 400);
    get(batch + revision + member.repeat(2), 400);
    get(batch + revision + member.repeat(5), 400);
    String missing = "&chunkId=" + UUID.randomUUID();
    get(batch + revision + missing, 404);
    get(batch + revision + member + missing, 404);
    get(batch + (revision + 1) + missing, 409);
    // A cached successful batch never satisfies a request for another revision.
    get(batch + (revision + 1) + member, 409);
    assertThat(get(batch + revision + member, 200)).isEqualTo(single);
    assertThat(chunk.get("plantId")).isEqualTo(plant.get("id"));
    assertThat(chunk.get("sceneRevision").asLong()).isEqualTo(revision);
    assertThat(chunk.get("chunk")).isEqualTo(descriptor);
    assertThat(chunk.get("children").size()).isZero();
    var bolt = checkInstances(chunk);
    checkLocation(path, scene, bolt);

    get("plants/" + UUID.randomUUID() + "/scene", 404);
    get(chunks + UUID.randomUUID() + query, 404);
    get(path + "/parts/" + UUID.randomUUID() + "/location", 404);
    for (String suffix :
        new String[] {
          "",
          "?revision=",
          "?revision=0",
          "?revision=-1",
          "?revision=1.5",
          "?revision=invalid",
          "?revision=9223372036854775808"
        }) {
      var invalid = get(chunkPath + suffix, 400);
      assertThat(invalid.path("code").asString()).as(suffix).isEqualTo("INVALID_REQUEST");
    }
    // A client with a stale descriptor must refresh even if its chunk no longer exists.
    for (String target : new String[] {chunkPath, chunks + UUID.randomUUID()}) {
      var stale = get(target + "?revision=" + (revision + 1), 409);
      assertThat(stale.path("code").asString()).isEqualTo("SCENE_REVISION_CHANGED");
    }
    assertThat(get(chunkPath + query, 200)).isEqualTo(chunk);
    assertThat(compressed(path + "/scene")).isEqualTo(scene);
    assertThat(compressed(chunkPath + query)).isEqualTo(chunk);
    var preferred =
        HttpRequest.newBuilder(api.resolve(chunkPath + query))
            .header("Accept-Encoding", "gzip;q=0.1, identity;q=0.9")
            .build();
    var plain = browser.send(preferred, HttpResponse.BodyHandlers.ofByteArray());
    assertThat(plain.headers().firstValue("Content-Encoding").orElse("identity"))
        .isEqualTo("identity");
    assertThat(json.readTree(plain.body())).isEqualTo(chunk);
  }

  private JsonNode compressed(String path) throws Exception {
    var request = HttpRequest.newBuilder(api.resolve(path)).header("Accept-Encoding", "gzip, br");
    var response = browser.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("Content-Type")).hasValue("application/json");
    assertThat(response.headers().firstValue("Content-Encoding")).hasValue("gzip");
    assertThat(response.headers().firstValue("Cache-Control").orElseThrow()).contains("no-store");
    try (var body = new GZIPInputStream(response.body())) {
      return json.readTree(body);
    }
  }

  private static void checkJointBounds(JsonNode bounds) {
    for (String axis : new String[] {"x", "z"}) {
      assertThat(bounds.at("/min/" + axis).asDouble()).isCloseTo(-0.11, within(1e-10));
      assertThat(bounds.at("/max/" + axis).asDouble()).isCloseTo(0.11, within(1e-10));
    }
    assertThat(bounds.at("/min/y").asDouble()).isCloseTo(-0.045, within(1e-10));
    assertThat(bounds.at("/max/y").asDouble()).isCloseTo(0.035, within(1e-10));
  }

  private static JsonNode checkInstances(JsonNode chunk) {
    var definitions = chunk.get("definitions");
    assertThat(definitions.size()).isEqualTo(5);
    var materials = new HashSet<String>();
    for (var material : chunk.get("materials")) {
      materials.add(material.get("id").asString());
      assertThat(material.get("baseColour").asString()).matches("#[A-Fa-f0-9]{6}");
    }
    assertThat(materials).hasSize(3);
    var assemblies = new HashSet<String>();
    for (var assembly : chunk.get("assemblies")) {
      assemblies.add(assembly.get("id").asString());
    }

    var ids = new HashSet<UUID>();
    var counts = new HashMap<String, Integer>();
    JsonNode bolt = null;
    for (var item : chunk.get("instances")) {
      assertThat(ids.add(UUID.fromString(item.get("id").asString()))).isTrue();
      assertThat(assemblies).contains(item.get("parentAssemblyId").asString());
      String key = item.get("definitionId").asString();
      var definition = definitions.get(key);
      assertThat(definition.get("id").asString()).isEqualTo(key);
      assertThat(materials).contains(definition.get("materialId").asString());
      counts.merge(definition.at("/geometry/generator").asString(), 1, Integer::sum);
      assertThat(item.get("properties").isObject()).isTrue();
      assertThat(item.get("worldMatrix").size()).isEqualTo(16);
      assertThat(item.at("/worldMatrix/15").asDouble()).isEqualTo(1.0);
      assertThat(item.at("/failureProbability/period").asString()).isEqualTo("YEAR");
      if ("J-101-B01".equals(item.get("instanceCode").asString())) {
        bolt = item;
      }
    }
    assertThat(ids).hasSize(35);
    assertThat(counts)
        .isEqualTo(Map.of("hex-bolt", 8, "washer", 16, "hex-nut", 8, "flange", 2, "gasket", 1));
    assertThat(bolt).isNotNull();
    assertThat(bolt.at("/failureProbability/source").asString()).isEqualTo("INSTANCE_OVERRIDE");
    assertThat(bolt.at("/failureProbability/percent").asDouble()).isZero();
    assertThat(bolt.at("/worldMatrix/12").asDouble()).isCloseTo(0.09, within(1e-10));
    assertThat(bolt.at("/worldMatrix/13").asDouble()).isCloseTo(0.025, within(1e-10));
    return bolt;
  }

  private void checkLocation(String path, JsonNode scene, JsonNode bolt) throws Exception {
    var location = get(path + "/parts/" + bolt.get("id").asString() + "/location", 200);
    assertThat(location.get("plantId")).isEqualTo(scene.get("plantId"));
    assertThat(location.get("partId")).isEqualTo(bolt.get("id"));
    assertThat(location.get("assemblyPath").size()).isEqualTo(2);
    assertThat(location.at("/assemblyPath/0/id")).isEqualTo(scene.at("/rootAssemblies/0/id"));
    assertThat(location.at("/assemblyPath/1/id")).isEqualTo(bolt.get("parentAssemblyId"));
    assertThat(location.at("/assemblyPath/1/code").asString()).isEqualTo("J-101");
    var bounds = location.get("bounds");
    assertThat(bounds.at("/min/y").asDouble()).isCloseTo(-0.045, within(1e-10));
    assertThat(bounds.at("/max/y").asDouble()).isCloseTo(0.035, within(1e-10));
    assertThat(bounds.at("/min/x").asDouble()).isStrictlyBetween(0.0, 0.09);
    assertThat(bounds.at("/max/x").asDouble()).isStrictlyBetween(0.09, 0.11);
  }

  JsonNode get(String path, int status) throws Exception {
    var request = HttpRequest.newBuilder(api.resolve(path)).timeout(Duration.ofSeconds(10)).build();
    var response = browser.send(request, HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode())
        .withFailMessage(
            "GET %s expected HTTP %d but received HTTP %d", path, status, response.statusCode())
        .isEqualTo(status);
    var body = json.readTree(response.body());
    if (status >= 400) {
      assertThat(response.headers().firstValue("Content-Type").orElse(""))
          .startsWith("application/problem+json");
      assertThat(body.get("status").asInt()).isEqualTo(status);
    }
    return body;
  }
}
