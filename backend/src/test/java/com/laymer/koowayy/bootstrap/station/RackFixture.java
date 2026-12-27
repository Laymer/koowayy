package com.laymer.koowayy.bootstrap.station;

/** Separate racks keep inventory and publication checks independent of equipment generation. */
public final class RackFixture {
  private RackFixture() {}

  public static Station generate() {
    var station = new Station(Station.NUCLEAR);
    for (int i = 1; i <= 10; i++) {
      String root = "NPP-" + 100 * i;
      station.assembly(null, root, root, "SYSTEM", Pose.at(0, 0, i * 3000));
      StructuralBay.rack(station, root, "RACK-" + i, Pose.ORIGIN, 32, 2400, 1000, 4000);
    }
    return station;
  }
}
