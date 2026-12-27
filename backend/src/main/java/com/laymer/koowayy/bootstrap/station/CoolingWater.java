package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.Map;

final class CoolingWater {
  private CoolingWater() {}

  static void install(Station s) {
    gallery(s, WATER, "CW-701", "Cooling water circulation", at(4000, 0, -13400));
    gallery(s, WATER, "CW-702", "Service water circulation", at(12000, 0, 8500));
  }

  /** The local origin is the centre of the elevated header projected to floor level. */
  static void gallery(Station s, String parent, String code, String name, Pose origin) {
    s.assembly(parent, code, name, "PUMP_GALLERY", origin);
    for (int i = 0; i < 8; i++) {
      String train = code + "-P" + (i + 1);
      var ports = Equipment.pump(s, code, train, at(2700 * i - 9450, 0, 4500));
      PumpCircuit.suction(s, train, ports.suction());
      PumpCircuit.discharge(s, train, ports.discharge());
    }
    header(s, code, true);
    header(s, code, false);
  }

  private static void header(Station s, String group, boolean supply) {
    String material = supply ? "SUPPLY" : "RETURN";
    String code = group + (supply ? "-S" : "-R");
    int y = supply ? 2000 : 440;
    s.assembly(
        group,
        code,
        supply ? "Delivery manifold" : "Return manifold",
        "HEADER",
        at(0, y, supply ? 0 : 1900));
    int start = -12000;
    HeatTransfer.blind(s, code, new Pose(start, 0, 0, 0, 0, 90));
    for (int i = 0; i < 8; i++) {
      int x = 2700 * i - 9450 - (supply ? 0 : 1100);
      Pipework.run(
          s,
          code,
          code + "-SPAN-" + i,
          material,
          at(start, 0, 0),
          at(x - 105, 0, 0),
          2,
          i == 0,
          false,
          y);
      s.part(code, "TEE-" + i, HeatTransfer.FITTING, new Pose(x, 0, 0, -90, 0, -90));
      start = x + 105;
    }
    Pipework.run(
        s, code, code + "-END", material, at(start, 0, 0), at(11850, 0, 0), 2, false, false, y);
    Valves.elbow(s, code, "BEND", new Pose(11850, 0, 0, 180, 0, -90), material);
    Pipework.run(
        s,
        code,
        code + "-RISER",
        material,
        at(12000, 150, 0),
        at(12000, 2600 - y, 0),
        supply ? 1 : 2,
        false,
        false,
        0);
    s.part(
        code,
        "DRUM",
        Stock.generated(
            "MN-DRUM",
            "Water surge vessel",
            "RETURN",
            1300,
            1300,
            3200,
            1940,
            "pressure-vessel",
            Map.of("outerDiameterMm", 1300, "lengthMm", 3200, "headDepthMm", 390)),
        at(12000, 2600 - y, 0));
    for (int side : new int[] {-1, 1}) {
      int x = 12000 + side * 570;
      Equipment.mountingPlate(s, code, "SHOE-" + side, x, -y, 0, 420, 420, 30, 340, 340, 180);
      s.part(
          code,
          "LEG-" + side,
          box("DRUM-LEG", "Surge vessel leg", "FRAME", 160, 2950, 180),
          at(x, 30 - y, 0));
    }
  }
}
