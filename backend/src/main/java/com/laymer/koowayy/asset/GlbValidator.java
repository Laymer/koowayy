package com.laymer.koowayy.asset;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Import-time checks for reviewed, uncompressed triangle exports. */
final class GlbValidator {
  static final JsonMapper JSON =
      JsonMapper.builder()
          .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
          .build();

  private GlbValidator() {}

  static void validate(byte[] bytes, long expectedTriangles) {
    var file = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
    require(
        bytes.length >= 28
            && file.getInt() == 0x46546C67
            && file.getInt() == 2
            && file.getInt() == bytes.length);
    int jsonLength = file.getInt();
    require(
        jsonLength > 0
            && jsonLength % 4 == 0
            && jsonLength <= bytes.length - 28
            && file.getInt() == 0x4E4F534A);
    JsonNode doc = JSON.readTree(bytes, 20, jsonLength);
    require("2.0".equals(doc.at("/asset/version").asString("")));
    rejectUris(doc);
    file.position(20 + jsonLength);
    int binaryLength = file.getInt();
    require(
        file.getInt() == 0x004E4942 && binaryLength == file.remaining() && binaryLength % 4 == 0);
    require(doc.path("buffers").isArray() && doc.path("buffers").size() == 1);
    int size = positive(doc.at("/buffers/0/byteLength"));
    require(binaryLength >= size && binaryLength - size <= 3);
    for (var view : doc.path("bufferViews")) {
      require(integer(view.path("buffer")) == 0);
      require(offset(view) <= size - positive(view.path("byteLength")));
    }
    for (var image : doc.path("images")) {
      entry(doc.path("bufferViews"), image.path("bufferView"));
    }
    long triangles = 0;
    require(doc.path("meshes").isArray());
    for (var mesh : doc.path("meshes")) {
      var primitives = mesh.path("primitives");
      require(primitives.isArray() && !primitives.isEmpty());
      for (var primitive : primitives) {
        require(!primitive.has("mode") || integer(primitive.path("mode")) == 4);
        int vertices = count(doc, primitive.at("/attributes/POSITION"), false);
        int elements =
            primitive.has("indices") ? count(doc, primitive.path("indices"), true) : vertices;
        require(elements % 3 == 0);
        triangles += elements / 3;
      }
    }
    require(triangles > 0 && triangles == expectedTriangles);
  }

  private static int count(JsonNode doc, JsonNode index, boolean indices) {
    var accessor = entry(doc.path("accessors"), index);
    var view = entry(doc.path("bufferViews"), accessor.path("bufferView"));
    int count = positive(accessor.path("count"));
    int component = integer(accessor.path("componentType"));
    int width;
    if (indices) {
      require("SCALAR".equals(accessor.path("type").asString("")));
      width =
          switch (component) {
            case 5121 -> 1;
            case 5123 -> 2;
            case 5125 -> 4;
            default -> throw new IllegalArgumentException("Invalid GLB index format");
          };
    } else {
      require(component == 5126 && "VEC3".equals(accessor.path("type").asString("")));
      width = 12;
    }
    long stride = view.has("byteStride") ? positive(view.path("byteStride")) : width;
    require(
        stride >= width
            && offset(accessor) + stride * (count - 1) + width
                <= positive(view.path("byteLength")));
    return count;
  }

  private static JsonNode entry(JsonNode list, JsonNode key) {
    int index = integer(key);
    require(list.isArray() && index < list.size() && list.path(index).isObject());
    return list.path(index);
  }

  private static int offset(JsonNode node) {
    return node.has("byteOffset") ? integer(node.path("byteOffset")) : 0;
  }

  private static int positive(JsonNode value) {
    int number = integer(value);
    require(number > 0);
    return number;
  }

  private static int integer(JsonNode value) {
    require(value.isIntegralNumber() && value.canConvertToInt() && value.asInt() >= 0);
    return value.asInt();
  }

  private static void rejectUris(JsonNode node) {
    require(!node.has("uri"));
    for (var child : node) rejectUris(child);
  }

  private static void require(boolean valid) {
    if (!valid)
      throw new IllegalArgumentException("Expected a self-contained GLB 2.0 triangle model");
  }
}
