package com.laymer.koowayy.delivery;

import java.io.StringReader;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import org.apache.tomcat.util.http.parser.AcceptEncoding;
import org.springframework.util.function.ThrowingSupplier;

final class ContentCodings {
  private ContentCodings() {}

  /** Order by client preference, breaking ties in the server's order (smallest copy first). */
  static List<String> preferred(String header, List<String> available) {
    var quality = new HashMap<String, Double>();
    var reader = new StringReader(header.toLowerCase(Locale.ROOT));
    for (var entry : ThrowingSupplier.of(() -> AcceptEncoding.parse(reader)).get()) {
      quality.put(entry.getEncoding(), entry.getQuality());
    }
    // Unless explicitly weighted, identity is the fallback, except when *;q=0 excludes it.
    if (quality.getOrDefault("*", 1.0) > 0) quality.putIfAbsent("identity", Double.MIN_VALUE);
    double wildcard = quality.getOrDefault("*", 0.0);
    return available.stream()
        .filter(coding -> quality.getOrDefault(coding, wildcard) > 0)
        .sorted(
            Comparator.<String>comparingDouble(coding -> quality.getOrDefault(coding, wildcard))
                .reversed())
        .toList();
  }
}
