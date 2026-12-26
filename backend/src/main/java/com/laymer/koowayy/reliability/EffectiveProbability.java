package com.laymer.koowayy.reliability;

import java.math.BigDecimal;

public record EffectiveProbability(BigDecimal percent, String period, String source) {
  public static EffectiveProbability resolve(
      BigDecimal defaultPercent,
      String defaultPeriod,
      BigDecimal overridePercent,
      String overridePeriod) {
    if ((overridePercent == null) != (overridePeriod == null)) {
      throw new IllegalArgumentException("Percentage and period overrides must be paired");
    }
    return overridePercent == null
        ? new EffectiveProbability(defaultPercent, defaultPeriod, "DEFINITION_DEFAULT")
        : new EffectiveProbability(overridePercent, overridePeriod, "INSTANCE_OVERRIDE");
  }
}
