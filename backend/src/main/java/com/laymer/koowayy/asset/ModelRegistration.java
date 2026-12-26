package com.laymer.koowayy.asset;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.flywaydb.core.Flyway;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
@Profile("migrate")
class ModelRegistration {
  @Bean
  @Order(0)
  ApplicationRunner registerModels(Flyway flyway, Environment environment) {
    return args -> {
      String configured = environment.getProperty("koowayy.models.directory", "");
      if (configured.isBlank()) return;
      var directory = Path.of(configured);
      if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
        throw new IllegalArgumentException("Expected a reviewed model directory");
      }
      var source = flyway.getConfiguration().getDataSource();
      var jdbc = JdbcClient.create(source);
      try (var files = Files.newDirectoryStream(directory, "*.model.json")) {
        new TransactionTemplate(new JdbcTransactionManager(source))
            .executeWithoutResult(status -> {
              for (Path entry : files) {
                try {
                  read(entry).register(jdbc);
                } catch (IOException e) {
                  throw new UncheckedIOException(e);
                }
              }
            });
      }
    };
  }

  static ReviewedModel read(Path entry) throws IOException {
    String name = entry.getFileName().toString();
    if (!name.matches("[a-z0-9-]+[.]model[.]json")) {
      throw new IllegalArgumentException("Invalid model manifest name");
    }
    var metadata =
        GlbValidator.JSON.readValue(file(entry, 64 * 1024), ReviewedModel.Manifest.class);
    String key = name.replace(".model.json", ".glb");
    var bytes = file(entry.resolveSibling(key), 64 * 1024 * 1024);
    try {
      String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
      if (!digest.equals(metadata.processedSha256())) {
        throw new IllegalArgumentException("Processed GLB checksum mismatch");
      }
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
    GlbValidator.validate(bytes, metadata.triangleCount());
    return new ReviewedModel(metadata, key, bytes);
  }

  private static byte[] file(Path path, int limit) throws IOException {
    if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) || Files.size(path) > limit) {
      throw new IllegalArgumentException("Missing, linked or oversized model file");
    }
    try (var input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
      byte[] content = input.readNBytes(limit + 1);
      if (content.length > limit) throw new IllegalArgumentException("Oversized model file");
      return content;
    }
  }
}
