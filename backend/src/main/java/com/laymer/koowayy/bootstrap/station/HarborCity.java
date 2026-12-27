package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.HarborParts.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Fictional city of two riverbanks. Rows run from north to south and the overview looks north. The
 * ordered feeder table also determines the order of the circuits in the city simulation.
 */
public final class HarborCity {
  record District(String code, String name, String sector, int demandMw) {}

  static final List<District> DISTRICTS =
      List.of(
          new District("D01", "Maple Heights", "residential", 200),
          new District("D02", "College Hill", "education", 280),
          new District("D03", "North Terminal", "transport", 320),
          new District("D04", "Museum Gardens", "leisure", 290),
          new District("D05", "Mercy Heights", "health", 300),
          new District("D06", "East Foundry", "industry", 340),
          new District("D07", "Port Exchange", "industry", 380),
          new District("D08", "Financial District", "commercial", 420),
          new District("D09", "Crown Square", "commercial", 590),
          new District("D10", "Beacon Park", "commercial", 540),
          new District("D11", "City Hall", "civic", 370),
          new District("D12", "Riverside", "residential", 300),
          new District("D13", "Ferry Point", "transport", 190),
          new District("D14", "Prospect Park", "leisure", 170),
          new District("D15", "Market Row", "residential", 230),
          new District("D16", "South Bank", "residential", 260),
          new District("D17", "Electric Avenue", "transport", 280),
          new District("D18", "Tide Works", "utilities", 248));

  static final Set<String> ROOTS =
      Stream.concat(Stream.of("INTAKE"), DISTRICTS.stream().map(District::code))
          .collect(Collectors.toUnmodifiableSet());

  private HarborCity() {}

  public static Station generate() {
    var city = new Station("HBC-001");
    var kit = new HarborParts(city);
    kit.assembly(null, "INTAKE", "Harbor grid and river crossings", "SYSTEM", 0, 0, 0);
    HarborRiver.install(kit);
    var paths = new ArrayList<List<List<Double>>>();
    var windows = new ArrayList<List<Double>>();
    var skyline = new ArrayList<List<Double>>();
    for (int i = 0; i < DISTRICTS.size(); i++) {
      var district = DISTRICTS.get(i);
      int x = (i % 6) * 300 - 750,
          z =
              switch (i / 6) {
                case 0 -> -410;
                case 1 -> -110;
                default -> 410;
              };
      kit.assembly(null, district.code(), district.name(), "SYSTEM", x, 0, z);
      int buildings = HarborBuildings.install(kit, district, i, x, z, windows, skyline);
      city.properties(
          district.code(),
          Map.of(
              "sector",
              district.sector(),
              "feeder",
              i + 1,
              "demandMw",
              district.demandMw(),
              "buildings",
              buildings));
      paths.add(feeder(x, z));
    }
    city.properties(
        "INTAKE",
        Map.of(
            "cityGrid",
            Map.of(
                "plantId",
                new Station(Station.NUCLEAR).plantId().toString(),
                "unitCount",
                10,
                "netPowerPerUnitGw",
                2,
                "reserveUnits",
                ModularAnnex.UNITS,
                "reserveUnitMw",
                ModularAnnex.UNIT_MW,
                "paths",
                paths,
                "windows",
                windows,
                "skyline",
                skyline)));
    return city;
  }

  static List<Double> point(double x, double y, double z) {
    return List.of(x, y, z);
  }

  /** Follow the quays, streets and centre bridge to each district transformer. */
  private static List<List<Double>> feeder(int x, int z) {
    var path = new ArrayList<List<Double>>();
    path.add(point(-830, 8, 105));
    path.add(point(-830, 3, 36));
    if (z > 0) {
      path.add(point(0, 3, 36));
      path.add(point(0, 11, 80));
      path.add(point(0, 11, 220));
      path.add(point(0, 3, 264));
      path.add(point(x + 50, 3, 264));
    } else {
      path.add(point(x + 50, 3, 36));
    }
    if (z != -110) path.add(point(x + 50, 3, z + 146));
    path.add(point(x + 120, 3, z + 146));
    path.add(point(x + 120, 5, z + 120));
    return List.copyOf(path);
  }
}
