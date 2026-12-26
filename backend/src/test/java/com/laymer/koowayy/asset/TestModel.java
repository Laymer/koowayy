package com.laymer.koowayy.asset;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/** A single triangle with no external resources. */
public final class TestModel {
  public static final UUID ID = UUID.fromString("22b22c0f-d3cb-4339-9eb3-18eb9aa02cba");

  private TestModel() {}

  static final String DOCUMENT =
      """
      {"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
       "nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],
       "buffers":[{"byteLength":36}],"bufferViews":[{"buffer":0,"byteLength":36}],
       "accessors":[{"bufferView":0,"componentType":5126,"count":3,
          "type":"VEC3","min":[0,0,0],"max":[1,1,1]}]}
      """;

  static byte[] glb(String document) {
    byte[] text = document.getBytes(StandardCharsets.UTF_8);
    int length = (text.length + 3) & ~3;
    int total = length + 28 + 36;
    var file = ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN);
    file.putInt(0x46546C67).putInt(2).putInt(total);
    file.putInt(length).putInt(0x4E4F534A).put(text);
    while (file.position() % 4 != 0) file.put((byte) ' ');
    file.putInt(36).putInt(0x004E4942);
    file.asFloatBuffer().put(new float[] {0, 0, 0, 1, 0, 0, 0, 1, 1});
    return file.array();
  }

  public static void verifyRejectedReimports(JdbcClient jdbc, Path directory) throws IOException {
    var manifest = directory.resolve("triangle.model.json");
    String approved = Files.readString(manifest);
    var original = ModelRegistration.read(manifest);
    Files.writeString(manifest, approved.replace("Koowayy tests", "Changed attribution"));
    var conflict = ModelRegistration.read(manifest);
    Files.writeString(manifest, approved);
    assertThatThrownBy(() -> conflict.register(jdbc)).isInstanceOf(IllegalStateException.class);
    jdbc.sql("UPDATE model_asset SET approval_status='REJECTED' WHERE id=?").param(ID).update();
    try {
      assertThatThrownBy(() -> original.register(jdbc)).isInstanceOf(IllegalStateException.class);
    } finally {
      jdbc.sql("UPDATE model_asset SET approval_status='APPROVED' WHERE id=?").param(ID).update();
    }
  }

  public static byte[] install(Path directory) throws IOException {
    Files.createDirectories(directory);
    var file = glb(DOCUMENT);
    Files.write(directory.resolve("triangle.glb"), file);
    String hash;
    try {
      hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(file));
    } catch (NoSuchAlgorithmException ex) {
      throw new AssertionError(ex);
    }
    Files.writeString(
        directory.resolve("triangle.model.json"),
        """
        {"id":"%s","approvalStatus":"APPROVED","originalFilename":"triangle.glb",
         "sourceUrl":"https://example.org/triangle","author":"Koowayy tests",
         "licenceId":"CC0-1.0","licenceUrl":"https://creativecommons.org/publicdomain/zero/1.0/",
         "acquiredOn":"2026-01-01","originalSha256":"%s","processedSha256":"%s",
         "triangleCount":1,"lengthMm":1000,"widthMm":1000,"heightMm":1000,
         "normalization":{"units":"m","upAxis":"Y"},
         "processingHistory":["Generated a test triangle in metres."]}
        """
            .formatted(ID, hash, hash));
    return file;
  }
}
