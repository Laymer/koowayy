package com.laymer.koowayy.bootstrap.station;

/** The primary and secondary water circuits meet only through the exchanger plates. */
final class CircuitStation {
  private CircuitStation() {}

  static Station generate() {
    var station = Layout.systems();
    HeatTransfer.install(station);
    PumpCircuit.install(station);
    PressureManagement.install(station);
    return station;
  }
}
