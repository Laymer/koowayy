package com.laymer.koowayy.bootstrap;

import com.laymer.koowayy.bootstrap.joint.JointSeed;
import com.laymer.koowayy.bootstrap.station.NuclearCampus;
import com.laymer.koowayy.bootstrap.station.StationWriter;
import com.laymer.koowayy.bootstrap.station.StationWriter.Hall;
import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
@Profile("migrate")
@ConditionalOnProperty(name = "koowayy.seed.enabled", havingValue = "true")
class SeedConfiguration {
  @Bean
  ApplicationRunner installSample(
      Flyway flyway, @Value("${koowayy.fixture:joint}") String fixture) {
    return args -> {
      var source = flyway.getConfiguration().getDataSource();
      new TransactionTemplate(new JdbcTransactionManager(source))
          .executeWithoutResult(tx -> {
            var jdbc = JdbcClient.create(source);
            // Serialize fixture checks even when the plant table is still empty.
            jdbc.sql("LOCK TABLE plant IN SHARE ROW EXCLUSIVE MODE").update();
            switch (fixture) {
              case "joint" -> {
                if (jdbc.sql(
                        "SELECT EXISTS (SELECT FROM plant WHERE code <> 'KDH-001' OR description IS DISTINCT FROM 'DN100 joint fixture')")
                    .query(Boolean.class)
                    .single())
                  throw new IllegalStateException(
                      "Use a separate Compose project for the joint fixture");
                JointSeed.seed(jdbc);
              }
              case "demo" -> StationWriter.installNetwork(jdbc);
              case "nuclear" -> StationWriter.installDemo(jdbc, false, NuclearCampus.generate());
              case "station" -> StationWriter.install(jdbc);
              case "stress" -> StationWriter.installStress(jdbc, Hall.STRESS);
              case "stress-million" -> StationWriter.installStress(jdbc, Hall.MILLION);
              default -> throw new IllegalArgumentException("Unknown sample fixture " + fixture);
            }
          });
    };
  }
}
