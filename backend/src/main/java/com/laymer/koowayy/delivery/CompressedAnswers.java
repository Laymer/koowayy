package com.laymer.koowayy.delivery;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

/**
 * Keeps compressed answers in memory. Reading, converting and compressing a large answer takes
 * several times longer than the rest of its request. The caller checks on every request who may see
 * an answer and whether it is still current.
 */
public final class CompressedAnswers {
  /** A quality of zero refuses an encoding. */
  private static final Pattern GZIP =
      Pattern.compile("\\bgzip\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))", Pattern.CASE_INSENSITIVE);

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
    byte[] answer = compress(content.get());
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
    response.varyBy(HttpHeaders.ACCEPT_ENCODING);
    return GZIP.matcher(acceptEncoding).find()
        ? response.header(HttpHeaders.CONTENT_ENCODING, "gzip").body(answer)
        : response.body(expand(answer));
  }

  private static byte[] compress(byte[] content) {
    var result = new ByteArrayOutputStream(content.length / 4);
    try (var gzip = new SmallestGzip(result)) {
      gzip.write(content);
    } catch (IOException failure) {
      throw new UncheckedIOException(failure);
    }
    return result.toByteArray();
  }

  private static byte[] expand(byte[] answer) {
    try (var gzip = new GZIPInputStream(new ByteArrayInputStream(answer))) {
      return gzip.readAllBytes();
    } catch (IOException failure) {
      throw new UncheckedIOException(failure);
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
