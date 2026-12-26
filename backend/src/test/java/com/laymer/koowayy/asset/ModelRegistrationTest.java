package com.laymer.koowayy.asset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.core.JacksonException;

class ModelRegistrationTest {
  @TempDir Path directory;

  @Test
  void requiresMatchingReviewedBytes() throws IOException {
    var bytes = TestModel.install(directory);
    var file = directory.resolve("triangle.model.json");
    var model = ModelRegistration.read(file);
    assertThat(model.content()).isEqualTo(bytes);
    assertThat(model.manifest().id()).isEqualTo(TestModel.ID);
    bytes[bytes.length - 1] ^= 1;
    Files.write(directory.resolve("triangle.glb"), bytes);
    assertThatThrownBy(() -> ModelRegistration.read(file))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("checksum");
  }

  @Test
  void rejectsUnapprovedOrUnreviewedInput() throws IOException {
    TestModel.install(directory);
    var file = directory.resolve("triangle.model.json");
    var valid = Files.readString(file);
    for (String invalid :
        new String[] {
          valid.replace("APPROVED", "PENDING"),
          valid.replace("APPROVED", "REJECTED"),
          valid.replace("triangle.glb", "../triangle.glb"),
          valid.replace("https://example.org", "file:///tmp"),
          valid.replace("CC0-1.0", " "),
          valid.replace("\"upAxis\":\"Y\"", "\"upAxis\":\"Z\""),
          valid.replace("\"approvalStatus\"", "\"approvalStatus\":\"PENDING\",\"approvalStatus\"")
        }) {
      Files.writeString(file, invalid);
      assertThatThrownBy(() -> ModelRegistration.read(file)).isInstanceOf(JacksonException.class);
    }
  }

  @Test
  void rejectsLinkedManifestAndBinary() throws IOException {
    TestModel.install(directory);
    var file = directory.resolve("triangle.model.json");
    var alias = Files.createSymbolicLink(directory.resolve("alias.model.json"), file);
    assertThatThrownBy(() -> ModelRegistration.read(alias))
        .isInstanceOf(IllegalArgumentException.class);
    var binary = directory.resolve("triangle.glb");
    var moved = Files.move(binary, directory.resolve("moved.glb"));
    Files.createSymbolicLink(binary, moved);
    assertThatThrownBy(() -> ModelRegistration.read(file))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void rejectsWrongFormatExternalReferencesAndOutOfBoundsData() {
    var glb = TestModel.glb(TestModel.DOCUMENT);
    for (int offset : new int[] {0, 4, 8, 12, 16, glb.length - 44, glb.length - 40}) {
      var invalid = glb.clone();
      invalid[offset] ^= 1;
      assertThatThrownBy(() -> GlbValidator.validate(invalid, 1))
          .isInstanceOf(IllegalArgumentException.class);
    }
    assertThatThrownBy(() -> GlbValidator.validate(glb, 2))
        .isInstanceOf(IllegalArgumentException.class);
    for (String invalid :
        new String[] {
          TestModel.DOCUMENT.replace("2.0", "1.0"),
          TestModel.DOCUMENT.replace(
              "\"asset\":", "\"images\":[{\"uri\":\"https://example.org/image\"}],\"asset\":"),
          TestModel.DOCUMENT.replace("\"buffers\":[{", "\"buffers\":[{\"uri\":\"../model.bin\","),
          TestModel.DOCUMENT.replace("\"buffer\":0", "\"buffer\":1"),
          TestModel.DOCUMENT.replace("\"buffer\":0", "\"buffer\":0,\"byteOffset\":4"),
          TestModel.DOCUMENT.replace("\"count\":3", "\"count\":6"),
          TestModel.DOCUMENT.replace("\"POSITION\":0", "\"POSITION\":1")
        }) {
      assertThatThrownBy(() -> GlbValidator.validate(TestModel.glb(invalid), 1))
          .isInstanceOf(IllegalArgumentException.class);
    }
  }
}
