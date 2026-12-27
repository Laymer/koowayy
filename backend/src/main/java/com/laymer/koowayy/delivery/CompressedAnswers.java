package com.laymer.koowayy.delivery;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.zip.Deflater;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.function.ThrowingSupplier;

/**
 * Keeps compressed answers in memory. Reading, converting and compressing a large answer takes
 * several times longer than the rest of its request. The caller checks on every request who may see
 * an answer and whether it is still current.
 */
public final class CompressedAnswers {
  private final long limit;
  private final Map<Object, byte[]> answers = new LinkedHashMap<>(16, 0.75f, true);
  private long size;

  /**
   * @param limit number of bytes to keep. The answers that were unused for the longest time go
   *     first.
   */
  public CompressedAnswers(long limit) {
    this.limit = limit;
  }

  /**
   * Callers never wait for each other, so two of them can prepare the same answer.
   *
   * @param key must change whenever the content changes
   */
  public byte[] get(Object key, Supplier<byte[]> content) {
    synchronized (this) {
      byte[] known = answers.get(key);
      if (known != null) return known;
    }
    byte[] original = content.get();
    byte[] answer = ThrowingSupplier.of(() -> compress(original)).get();
    synchronized (this) {
      if (answers.putIfAbsent(key, answer) == null) size += answer.length;
      for (var unused = answers.values().iterator(); size > limit; unused.remove()) {
        size -= unused.next().length;
      }
    }
    return answer;
  }

  /** Browsers get the compressed bytes as they are, other clients the original content. */
  public static ResponseEntity<byte[]> send(
      byte[] answer, String acceptEncoding, ResponseEntity.BodyBuilder response) {
    var accepted = ContentCodings.preferred(acceptEncoding, List.of("gzip", "identity"));
    if (accepted.isEmpty()) {
      return ResponseEntity.status(HttpStatus.NOT_ACCEPTABLE)
          .varyBy(HttpHeaders.ACCEPT_ENCODING)
          .build();
    }
    response.varyBy(HttpHeaders.ACCEPT_ENCODING);
    if (accepted.getFirst().equals("gzip")) {
      return response.header(HttpHeaders.CONTENT_ENCODING, "gzip").body(answer);
    }
    // When the client also allows gzip at a lower quality, stop Tomcat from compressing
    // the JSON again after we explicitly chose the original bytes.
    if (accepted.contains("gzip")) response.header(HttpHeaders.CONTENT_ENCODING, "identity");
    return response.body(ThrowingSupplier.of(() -> expand(answer)).get());
  }

  private static byte[] compress(byte[] content) throws IOException {
    var result = new ByteArrayOutputStream(content.length / 4);
    try (var gzip = new SmallestGzip(result)) {
      gzip.write(content);
    }
    return result.toByteArray();
  }

  private static byte[] expand(byte[] answer) throws IOException {
    try (var gzip = new GZIPInputStream(new ByteArrayInputStream(answer))) {
      return gzip.readAllBytes();
    }
  }

  /** Each answer is compressed only once, which leaves time for the best compression. */
  private static final class SmallestGzip extends GZIPOutputStream {
    SmallestGzip(ByteArrayOutputStream target) throws IOException {
      super(target);
      def.setLevel(Deflater.BEST_COMPRESSION);
    }
  }
}
