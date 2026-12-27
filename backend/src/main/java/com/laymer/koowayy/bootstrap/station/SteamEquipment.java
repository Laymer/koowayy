package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.station.NuclearLayout.*;
import static com.laymer.koowayy.bootstrap.station.Pose.at;

final class SteamEquipment {
  private SteamEquipment() {}

  static void install(Station s) {
    for (int i = 0; i < 2; i++) {
      int sign = i == 0 ? -1 : 1;
      String code = "SG-" + (301 + i);
      s.assembly(
          STEAM, code, "Steam generator " + (i + 1), "STEAM_GENERATOR", at(sign * 5250, 0, -1600));
      s.part(code, "BASE", slab(3800, 400, 3800), Pose.ORIGIN);
      s.part(
          code,
          "SKIRT",
          course("SG-LOW", "Generator pedestal", "FRAME", 3000, 2160, 1400, 130, 360),
          at(0, 400, 0));
      s.part(
          code,
          "BODY",
          course("SG-BODY", "Lower shell", "STEEL", 2160, 2160, 5700, 80, 360),
          at(0, 1800, 0));
      s.part(
          code,
          "FLARE",
          course("SG-FLARE", "Transition shell", "SS316L", 2160, 3200, 900, 80, 360),
          at(0, 7500, 0));
      s.part(
          code,
          "DRUM",
          course("SG-DRUM", "Upper shell", "STEEL", 3200, 3200, 3600, 80, 360),
          at(0, 8400, 0));
      s.part(code, "HEAD", cover("SG-HEAD", "Top cover", "FRAME", 3300, 450), at(0, 12000, 0));
      for (int y : new int[] {2100, 4800, 7100})
        s.part(
            code,
            "BAND-" + y,
            course("SG-BAND", "Support band", "FRAME", 2310, 2310, 230, 75, 360),
            at(0, y, 0));
      for (int j = 0; j < 12; j++) {
        String foot = code + "-CLIP-" + j;
        s.assembly(code, foot, "Pedestal anchor", "MOUNT", new Pose(0, 400, 0, 0, 30 * j, 0));
        Equipment.mountingPlate(s, foot, "PLATE", 0, 0, 1700, 250, 260, 30, 190, 200, 170);
      }
      // Paired insulated transfer lines between exterior equipment shells.
      for (int j = 0; j < 2; j++) {
        int y = 3300 + j * 3000;
        String link = code + "-LINE-" + j;
        s.assembly(
            code,
            link,
            "Transfer line " + (j + 1),
            "PIPE_GROUP",
            new Pose(0, y, 0, 0, -sign * 90, 0));
        s.part(
            link,
            "LINK",
            course(
                "SG-TRANSFER-" + j,
                "Insulated transfer pipe",
                j == 0 ? "RETURN" : "SUPPLY",
                560,
                560,
                2890,
                40,
                360),
            new Pose(0, 0, 1050, 90, 0, 0));
        for (int k = 0; k < 4; k++)
          s.part(
              link,
              "BAND-" + k,
              course("SG-JACKET", "Insulation retaining ring", "SS316L", 610, 610, 100, 25, 360),
              new Pose(0, 0, 1300 + 700 * k, 90, 0, 0));
      }
    }
  }
}
