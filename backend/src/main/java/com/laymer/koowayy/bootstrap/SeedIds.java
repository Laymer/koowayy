package com.laymer.koowayy.bootstrap;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Stable references shared by catalogue, fixture and facility builders. */
public final class SeedIds {
  private SeedIds() {}

  public static UUID id(String kind, String code) {
    return UUID.nameUUIDFromBytes(
        ("koowayy/" + kind + "/" + code).getBytes(StandardCharsets.UTF_8));
  }
}
