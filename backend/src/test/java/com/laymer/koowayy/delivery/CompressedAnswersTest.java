package com.laymer.koowayy.delivery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.ResponseEntity;

class CompressedAnswersTest {
  private final List<String> prepared = new ArrayList<>();
  private final CompressedAnswers answers = new CompressedAnswers(2_500);

  @Test
  void preparesAnAnswerOnlyOnce() {
    byte[] first = answer("a");
    assertThat(answer("a")).isSameAs(first);
    assertThat(prepared).containsExactly("a");
  }

  @Test
  void forgetsTheAnswerThatWasUnusedForTheLongestTime() {
    for (String key : new String[] {"a", "b", "a", "c", "a", "c", "b"}) answer(key);
    assertThat(prepared).containsExactly("a", "b", "c", "b");
  }

  @Test
  void sendsAnAnswerThatIsTooLargeToKeep() {
    var small = new CompressedAnswers(100);
    byte[] content = content("a");
    for (int i = 0; i < 2; i++) {
      byte[] answer = small.get("a", () -> content);
      var response = CompressedAnswers.send(answer, "", ResponseEntity.ok());
      assertThat(response.getBody()).isEqualTo(content);
      assertThat(response.getHeaders().getFirst("Content-Encoding")).isNull();
    }
  }

  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "gzip, deflate, br, zstd | true",
        "br;q=1.0, GZIP;q=0.5 | true",
        "gzip;q=0.001 | true",
        "gzip;q=0 | false",
        "gzip; q=0.0, br | false",
        "br | false"
      })
  void followsTheEncodingsOfTheClient(String accepted, boolean compressed) {
    byte[] answer = answer("a");
    var response = CompressedAnswers.send(answer, accepted, ResponseEntity.ok());
    assertThat(response.getBody()).isEqualTo(compressed ? answer : content("a"));
    assertThat(response.getHeaders().getFirst("Content-Encoding"))
        .isEqualTo(compressed ? "gzip" : null);
    assertThat(response.getHeaders().getVary()).containsExactly("Accept-Encoding");
  }

  @Test
  void repeatsWhatFailed() {
    assertThrows(
        IllegalStateException.class,
        () ->
            answers.get(
                "a",
                () -> {
                  throw new IllegalStateException("Not published");
                }));
    answer("a");
    assertThat(prepared).containsExactly("a");
  }

  private byte[] answer(String key) {
    return answers.get(
        key,
        () -> {
          prepared.add(key);
          return content(key);
        });
  }

  /** Random bytes keep their size, so two of these answers fit into the limit. */
  private static byte[] content(String key) {
    var content = new byte[1_000];
    new Random(key.hashCode()).nextBytes(content);
    return content;
  }
}
