package com.laymer.koowayy.bootstrap.station;

/**
 * Assemble the exhibition site in a fixed order. Only the migrator writes the resulting inventory.
 */
public final class NuclearStation {
  private NuclearStation() {}

  public static Station generate() {
    var station = new Station(Station.NUCLEAR);
    NuclearLayout.roots(station);
    Containment.install(station);
    ReactorExterior.install(station);
    SteamEquipment.install(station);
    TurbineTrain.install(station);
    Condensation.install(station);
    CoolingTowers.install(station);
    CoolingWater.install(station);
    NuclearServices.install(station);
    NuclearStructures.install(station);
    return station;
  }
}
