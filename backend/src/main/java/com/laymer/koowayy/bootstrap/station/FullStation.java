package com.laymer.koowayy.bootstrap.station;

final class FullStation {
  private FullStation() {}

  static Station generate() {
    var s = CircuitStation.generate();
    AccessStructures.install(s);
    Maintenance.install(s);
    return s;
  }
}
