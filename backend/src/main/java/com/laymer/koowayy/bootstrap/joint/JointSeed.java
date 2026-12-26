package com.laymer.koowayy.bootstrap.joint;

import com.laymer.koowayy.geometry.DefinitionValidator;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Installs the DN100 joint in a dedicated preparation transaction. */
@Configuration(proxyBeanMethods = false)
@Profile("migrate")
@ConditionalOnProperty(name = "koowayy.seed.enabled", havingValue = "true")
public class JointSeed {
  private static final int TOP = JointCatalogue.GASKET_THICKNESS + JointCatalogue.FLANGE_THICKNESS;
  private static final int BOLT_FACE = TOP + JointCatalogue.WASHER_THICKNESS;
  private static final UUID PLANT = id("plant", "KDH-001");
  private static final UUID ROOT = id("assembly", "KDH-001/SYS-100");
  private static final UUID JOINT = id("assembly", "KDH-001/J-101");

  @Bean
  ApplicationRunner installJoint(Flyway flyway) {
    return args -> {
      var source = flyway.getConfiguration().getDataSource();
      new TransactionTemplate(new JdbcTransactionManager(source))
          .executeWithoutResult(status -> seed(JdbcClient.create(source)));
    };
  }

  static UUID id(String kind, String code) {
    return UUID.nameUUIDFromBytes(
        ("koowayy/" + kind + "/" + code).getBytes(StandardCharsets.UTF_8));
  }

  public static void seed(JdbcClient jdbc) {
    JointCatalogue.install(jdbc);
    installHierarchy(jdbc);
    installParts(jdbc);
    DefinitionValidator.validate(jdbc);
    new com.laymer.koowayy.scene.SceneBuilder(jdbc).rebuild(PLANT);
  }

  private static void installHierarchy(JdbcClient jdbc) {
    // The circuit origin is 1 m east of the joint. The flange rim and the two ends of
    // the bolt determine the world envelope of this single-joint fixture.
    double radius = JointCatalogue.FLANGE_DIAMETER / 2000.0;
    String bounds =
        """
        {"min":{"x":-%1$s,"y":%2$s,"z":-%1$s},"max":{"x":%1$s,"y":%3$s,"z":%1$s}}
        """
            .formatted(
                radius,
                (BOLT_FACE - JointCatalogue.BOLT_LENGTH) / 1000.0,
                (BOLT_FACE + JointCatalogue.HEAD_HEIGHT) / 1000.0);
    jdbc.sql(
            """
            INSERT INTO plant (id, code, name, description, bounds)
            VALUES (?, 'KDH-001', 'Kőris District Heating Station', 'DN100 joint fixture', ?::jsonb)
            ON CONFLICT (id) DO NOTHING
            """)
        .params(PLANT, bounds)
        .update();
    jdbc.sql(
            """
            INSERT INTO assembly
                (id, plant_id, parent_assembly_id, code, name, assembly_type, position_x, bounds)
            VALUES (?, ?, NULL, 'SYS-100', 'Primary heating circuit', 'SYSTEM', 1, ?::jsonb),
                   (?, ?, ?, 'J-101', 'DN100 flanged joint', 'JOINT', -1, ?::jsonb)
            ON CONFLICT (id) DO NOTHING
            """)
        .params(ROOT, PLANT, bounds, JOINT, PLANT, ROOT, bounds)
        .update();
  }

  private static void installParts(JdbcClient jdbc) {
    // Local millimetres. Flange origins lie on the two sealing faces.
    int bottom = -JointCatalogue.FLANGE_THICKNESS;
    int nutFace = bottom - JointCatalogue.WASHER_THICKNESS;

    place(jdbc, "F01", "FL-DN100", 0, 0, 0, 0, 0, null);
    place(jdbc, "G01", "G-DN100", 0, 0, 0, 0, 0, null);
    place(jdbc, "F02", "FL-DN100", 0, JointCatalogue.GASKET_THICKNESS, 0, 180, 0, null);

    for (int i = 0; i < JointCatalogue.HOLES; i++) {
      String suffix = String.format(Locale.ROOT, "%02d", i + 1);
      double angle = 360.0 * i / JointCatalogue.HOLES;
      double radius = JointCatalogue.BOLT_CIRCLE / 2.0;
      double x = radius * StrictMath.cos(StrictMath.toRadians(angle));
      double z = -radius * StrictMath.sin(StrictMath.toRadians(angle));
      Double override =
          switch (i) {
            case 0 -> 0.0;
            case 1 -> 0.35;
            default -> null;
          };
      place(jdbc, "B" + suffix, "HB-M16", x, BOLT_FACE, z, 0, angle, override);
      place(
          jdbc, "N" + suffix, "HN-M16", x, nutFace - JointCatalogue.NUT_HEIGHT, z, 0, angle, null);
      place(jdbc, "WL" + suffix, "W-17", x, nutFace, z, 0, angle, null);
      place(jdbc, "WU" + suffix, "W-17", x, TOP, z, 0, angle, null);
    }
  }

  private static void place(
      JdbcClient jdbc,
      String suffix,
      String definition,
      double x,
      double y,
      double z,
      double rotationX,
      double rotationY,
      Double override) {
    String code = "J-101-" + suffix;
    jdbc.sql(
            """
            INSERT INTO part_instance
                (id, plant_id, parent_assembly_id, definition_id, instance_code,
                 position_x, position_y, position_z, rotation_x, rotation_y,
                 failure_percent_override, failure_period_override)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO NOTHING
            """)
        .params(
            id("instance", "KDH-001/" + code),
            PLANT,
            JOINT,
            id("definition", definition),
            code,
            x / 1000,
            y / 1000,
            z / 1000,
            rotationX,
            rotationY,
            override,
            override == null ? null : "YEAR")
        .update();
  }
}
