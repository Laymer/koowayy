package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * An exhibition campus. Distances are illustrative and net export is a fictional nameplate value.
 */
public final class NuclearCampus {
  static final int COLUMNS = 5;
  static final int UNITS = COLUMNS * 2;
  private static final int STEP = 70000;
  private static final int LINE = 18000;
  static final Set<String> ROOTS =
      IntStream.rangeClosed(0, UNITS)
          .mapToObj(i -> i == 0 ? "GRID" : "UNIT-" + tag(i))
          .collect(Collectors.toUnmodifiableSet());

  private NuclearCampus() {}

  private static String tag(int n) {
    return String.format(Locale.ROOT, "%02d", n);
  }

  public static Station generate() {
    return generate(null);
  }

  static Station generate(Station city) {
    var site = new Station(Station.NUCLEAR);
    var unit = NuclearStation.generate();
    var routes = new ArrayList<List<List<Double>>>();
    for (int i = 1; i <= UNITS; i++) copyUnit(site, unit, i);
    site.assembly(null, "GRID", "Grid export and transformers", "SYSTEM", Pose.ORIGIN);
    for (int row = 0; row < 2; row++) {
      int z = row == 0 ? -31000 : 31000;
      String bus = "BUS-" + (row + 1);
      site.assembly("GRID", bus, "Export bus " + (row + 1), "BUS", at(0, 0, z + 21000));
      for (int col = 0; col < COLUMNS; col++) {
        int i = row * COLUMNS + col + 1;
        int x = (col - 2) * STEP;
        transformer(site, i, x + 34000, z + 4000);
        // Generator terminal, transformer, collection bus and final outgoing span.
        routes.add(
            List.of(
                point(x + 21700, 5800, z + 4000),
                point(x + 21700, 12000, z + 4000),
                point(x + 34000, 12000, z + 4000),
                point(x + 34000, 8000, z + 4000),
                point(x + 34000, LINE, z + 21000),
                point(209000, LINE, z + 21000)));
      }
      for (int tower = 0; tower <= 9; tower++) {
        int x = -106000 + tower * 35000;
        pylon(site, bus, "PY-" + row + "-" + tower, x);
        if (tower < 9)
          for (int phase = -1; phase <= 1; phase++)
            site.part(
                bus,
                "SPAN-" + tower + "-" + phase,
                course("SPAN", "Grid conductor", "IRON", 130, 130, 35000, 30, 360),
                new Pose(x, LINE, phase * 2300, 0, 0, -90));
      }
    }
    var flow = new java.util.LinkedHashMap<String, Object>();
    flow.put("unitCount", UNITS);
    flow.put("netPowerPerUnitGw", 2);
    flow.put("paths", routes);
    if (city != null) {
      flow.put("cityId", city.plantId().toString());
      flow.put("reserveUnits", ModularAnnex.UNITS);
      flow.put("reserveUnitMw", ModularAnnex.UNIT_MW);
      flow.put("reservePaths", ModularAnnex.install(site));
      var intake = (Map<?, ?>) city.properties("INTAKE").get("cityGrid");
      flow.put("skyline", intake.get("skyline"));
    }
    site.properties("GRID", Map.of("energyFlow", Map.copyOf(flow)));
    return site;
  }

  private static List<Double> point(int x, int y, int z) {
    return List.of(x / 1000., y / 1000., z / 1000.);
  }

  private static void copyUnit(Station site, Station source, int i) {
    String code = "UNIT-" + tag(i);
    String prefix = i == 1 ? "" : "U" + tag(i) + "-";
    site.assembly(
        null,
        code,
        "Generating unit " + tag(i),
        "SYSTEM",
        at(((i - 1) % COLUMNS - 2) * STEP, 0, i <= COLUMNS ? -31000 : 31000));
    for (var a : source.assemblies()) {
      boolean area = a.parent() == null;
      site.assembly(
          area ? code : prefix + a.parent(),
          prefix + a.code(),
          a.name(),
          area ? "GROUP" : a.type(),
          a.pose());
    }
    for (var p : source.parts())
      site.part(
          prefix + p.parent(), p.code().substring(p.parent().length() + 1), p.item(), p.pose());
  }

  private static void transformer(Station s, int i, int x, int z) {
    String code = "TR-" + tag(i);
    s.assembly("GRID", code, "Generator transformer " + tag(i), "TRANSFORMER", at(x, 0, z));
    s.part(code, "RAFT", slab(5600, 400, 7000), at(0, -400, 0));
    s.part(
        code,
        "TANK",
        box("TRANSFORMER", "Transformer tank", "FRAME", 2800, 4700, 5200),
        Pose.ORIGIN);
    for (int side : new int[] {-1, 1})
      for (int fin = 0; fin < 12; fin++)
        s.part(
            code,
            "FIN-" + side + "-" + fin,
            box("FIN", "Radiator panel", "STEEL", 920, 3450, 140),
            at(side * 1860, 550, fin * 400 - 2200));
    for (int phase = -1; phase <= 1; phase++) {
      int off = phase * 1400;
      s.part(
          code,
          "INSULATOR-" + phase,
          course("BUSHING", "Terminal bushing", "BRONZE", 550, 290, 3300, 80, 360),
          at(0, 4700, off));
      for (int k = 0; k < 8; k++)
        s.part(
            code,
            "SHED-" + phase + "-" + k,
            course("SHED", "Insulator skirt", "CONCRETE", 740, 540, 140, 170, 360),
            at(0, 4950 + 350 * k, off));
      s.part(
          code,
          "LEAD-" + phase,
          course("LEAD", "Generator lead", "BRONZE", 190, 190, 12300, 40, 360),
          new Pose(-12300, 12000, off, 0, 0, -90));
      s.part(
          code,
          "RISE-" + phase,
          course("RISE", "Generator riser", "BRONZE", 190, 190, 6200, 40, 360),
          at(-12300, 5800, off));
      s.part(
          code,
          "DROP-" + phase,
          course("DROP", "Transformer drop", "BRONZE", 190, 190, 4000, 40, 360),
          at(0, 8000, off));
      double run = 17000 + phase * 900;
      s.part(
          code,
          "FEED-" + phase,
          course(
              "FEED-" + phase,
              "Bus feeder",
              "STEEL",
              160,
              160,
              (int) Math.round(Math.hypot(run, 10000)),
              30,
              360),
          new Pose(0, 8000, off, Math.toDegrees(Math.atan2(run, 10000)), 0, 0));
    }
  }

  private static void pylon(Station s, String parent, String code, int x) {
    s.assembly(parent, code, "Transmission support", "PYLON", at(x, 0, 0));
    s.part(code, "BASE", slab(2400, 500, 3400), at(0, -500, 0));
    for (int sign : new int[] {-1, 1}) {
      Equipment.mountingPlate(
          s, code, "PLATE-" + sign, 0, 0, sign * 1000, 1000, 1000, 70, 840, 840, 300);
      s.part(
          code,
          "POST-" + sign,
          box("PYLON", "Transmission column", "FRAME", 490, 17430, 490),
          at(0, 70, sign * 1000));
    }
    for (int j = 0; j < 5; j++)
      s.part(
          code,
          "BRACE-" + j,
          box("CROSS", "Cross brace", "STEEL", 370, 260, 1510),
          at(0, 2200 + j * 3000, 0));
    s.part(
        code,
        "ARM",
        box("CROSSARM", "Conductor crossarm", "FRAME", 620, 500, 5400),
        at(0, 17500, 0));
  }
}
