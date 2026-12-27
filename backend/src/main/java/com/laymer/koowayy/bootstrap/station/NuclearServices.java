package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

final class NuclearServices {
  private NuclearServices() {}

  static void install(Station s) {
    s.assembly(WORKSHOP, "NMA-1001", "Maintenance bench", "WORKBENCH", at(-12000, 0, 8100));
    Maintenance.frame(s, "NMA-1001", 1800, 800, 900);
    s.part("NMA-1001", "IMPELLER", Equipment.impeller(), at(-300, 900, 0));
    Pipework.joint(s, "NMA-1001", "NM-JOINT", at(300, 945, 0));
    Maintenance.stand(s, WORKSHOP, "NMA-1002", -13400);
    Maintenance.rack(s, WORKSHOP, "NMA-1003", -14500);
    Maintenance.rack(s, WORKSHOP, "NMA-1004", -8250);
    for (int i = 0; i < 6; i++) {
      String code = "PI-" + (801 + i);
      s.assembly(
          INSTRUMENTS,
          code,
          "Local instrument station " + (i + 1),
          "INSTRUMENT",
          at(14500, 0, -7000 + i * 2800));
      Equipment.mountingPlate(s, code, "BASE", 0, 0, 0, 650, 480, 30, 570, 400, 170);
      s.part(
          code,
          "POST",
          box("PEDESTAL", "Instrument pedestal", "FRAME", 240, 820, 170),
          at(0, 30, 0));
      s.part(
          code,
          "CABINET",
          box("CABINET", "Instrument enclosure", "PUMP", 1050, 760, 500),
          at(0, 850, 0));
      for (int j = 0; j < 3; j++)
        s.part(
            code,
            "DIAL-" + j,
            Stock.generated(
                "MN-GAUGE",
                "Local pressure gauge",
                "STEEL",
                160,
                60,
                220,
                1.3,
                "pressure-gauge",
                Map.of(
                    "dialDiameterMm",
                    160,
                    "depthMm",
                    60,
                    "rangeBar",
                    25,
                    "stemDiameterMm",
                    18,
                    "stemLengthMm",
                    60)),
            at(j * 330 - 330, 1610, 0));
    }
  }
}
