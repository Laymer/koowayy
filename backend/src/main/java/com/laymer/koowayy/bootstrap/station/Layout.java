package com.laymer.koowayy.bootstrap.station;

import java.util.List;
import java.util.Locale;

/** Open hall, 36 × 22 m. Origin on the floor, X along the headers and +Z towards maintenance. */
final class Layout {
  static final String PRIMARY = "SYS-100",
      TRANSFER = "SYS-200",
      SECONDARY = "SYS-300",
      PRESSURE = "SYS-400",
      STRUCTURE = "SYS-500",
      INSTRUMENTS = "SYS-600",
      MAINTENANCE = "SYS-700";
  static final int PRIMARY_SUPPLY_Z = -8500, PRIMARY_RETURN_Z = -6500;
  static final int SECONDARY_SUPPLY_Z = 1200, SECONDARY_RETURN_Z = 3100;
  static final int EXCHANGER_Z = -2400, PUMP_Z = 5700;
  static final List<Integer> EXCHANGERS = List.of(-9000, 0, 9000);
  static final List<Integer> PUMPS = List.of(-12000, -5500, 1000, 7500);

  private Layout() {}

  static Station systems() {
    Station s = new Station();
    system(s, PRIMARY, "Primary heating circuit");
    system(s, TRANSFER, "Heat transfer station");
    system(s, SECONDARY, "Secondary circulation");
    system(s, PRESSURE, "Pressure management");
    system(s, STRUCTURE, "Structural support");
    system(s, INSTRUMENTS, "Instrumentation");
    system(s, MAINTENANCE, "Maintenance area");
    return s;
  }

  private static void system(Station s, String code, String name) {
    s.assembly(null, code, name, "SYSTEM", Pose.ORIGIN);
  }

  static String tag(String family, int number) {
    if (family.isBlank() || number < 1) throw new IllegalArgumentException("Invalid equipment tag");
    return String.format(Locale.ROOT, "%s-%03d", family, number);
  }
}
