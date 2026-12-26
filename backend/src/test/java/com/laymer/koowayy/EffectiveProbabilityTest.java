package com.laymer.koowayy;

import static com.laymer.koowayy.reliability.EffectiveProbability.resolve;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.laymer.koowayy.reliability.EffectiveProbability;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class EffectiveProbabilityTest {
  @Test
  void inheritsOnlyWhenBothOverridesAreAbsent() {
    var rate = new BigDecimal("0.123456789");
    assertThat(resolve(rate, "MONTH", null, null))
        .isEqualTo(new EffectiveProbability(rate, "MONTH", "DEFINITION_DEFAULT"));
    for (String value : new String[] {"0", "0.123456789", "100"}) {
      var override = new BigDecimal(value);
      assertThat(resolve(rate, "MONTH", override, "DAY"))
          .isEqualTo(new EffectiveProbability(override, "DAY", "INSTANCE_OVERRIDE"));
    }
    assertThat(resolve(rate, "MONTH", rate, "MONTH").source()).isEqualTo("INSTANCE_OVERRIDE");
  }

  @Test
  void rejectsIncompleteOverridesInsteadOfMixingPeriods() {
    assertThrows(
        IllegalArgumentException.class,
        () -> resolve(BigDecimal.ONE, "YEAR", BigDecimal.ZERO, null));
    assertThrows(
        IllegalArgumentException.class, () -> resolve(BigDecimal.ONE, "YEAR", null, "DAY"));
  }
}
