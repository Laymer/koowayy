package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.lang.classfile.ClassFile;
import java.lang.classfile.constantpool.MemberRefEntry;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.spi.ToolProvider;
import org.junit.jupiter.api.Test;

class ArchitectureTest {
  private static final String ROOT = "com.laymer.koowayy.";
  private static final Path CLASSES = Path.of("target/classes");
  private static final Set<String> MODULES =
      Set.of(
          "KoowayyApplication",
          "asset",
          "authentication",
          "authorization",
          "bootstrap",
          "catalogue",
          "delivery",
          "geometry",
          "plant",
          "reliability",
          "scene");

  @Test
  void compiledFeatureDependenciesStayWithinReviewedBoundaries() {
    var output = new StringWriter();
    var writer = new PrintWriter(output);
    var jdeps = ToolProvider.findFirst("jdeps").orElseThrow();
    int status = jdeps.run(writer, writer, "-verbose:class", "-filter:none", CLASSES.toString());
    assertThat(status).withFailMessage(output::toString).isZero();

    var seen = new HashSet<String>();
    var controllers = new HashSet<String>();
    var jdbcClients = new HashSet<String>();
    var violations = new ArrayList<String>();
    for (String line : output.toString().lines().toList()) {
      String[] edge = line.strip().split("\\s+", 4);
      if (edge.length < 3 || !edge[1].equals("->") || !edge[0].startsWith(ROOT)) continue;
      String source = edge[0].substring(ROOT.length());
      String target = edge[2];
      seen.add(module(source));
      String topLevel = source.replaceFirst("\\$.*$", "");
      if (target.equals("org.springframework.stereotype.Controller")
          || target.equals("org.springframework.web.bind.annotation.RestController")) {
        controllers.add(topLevel);
      }
      if (jdbc(target)) jdbcClients.add(topLevel);
      if (target.startsWith(ROOT) && !allowed(source, target.substring(ROOT.length()))) {
        violations.add(source + " -> " + target);
      }
    }
    assertThat(seen).containsExactlyInAnyOrderElementsOf(MODULES);
    assertThat(controllers).isNotEmpty().doesNotContainAnyElementsOf(jdbcClients);
    assertThat(violations).isEmpty();
  }

  private static String module(String name) {
    return name.split("[.$]", 2)[0];
  }

  private static boolean allowed(String source, String target) {
    String from = module(source);
    String to = module(target);
    if (from.equals(to)) return true;
    return switch (from) {
      case "authorization" ->
          target.equals("authentication.Viewer")
              || source.equals("authorization.SecurityConfiguration")
                  && target.equals("bootstrap.ShellController");
      case "bootstrap" -> to.equals("geometry") || to.equals("scene");
      case "plant" -> to.equals("catalogue") || to.equals("reliability");
      case "scene" -> to.equals("catalogue") || to.equals("reliability") || to.equals("delivery");
      case "catalogue" -> to.equals("reliability");
      case "asset" -> to.equals("delivery");
      default -> false;
    };
  }

  private static boolean jdbc(String type) {
    return type.startsWith("java.sql.")
        || type.startsWith("javax.sql.")
        || type.startsWith("org.springframework.jdbc.");
  }

  @Test
  void onlyInstallationCodeReferencesJdbcWriteMethods() throws IOException {
    var writers = new HashSet<String>();
    try (var files = Files.walk(CLASSES)) {
      for (Path path : files.filter(p -> p.toString().endsWith(".class")).toList()) {
        var model = ClassFile.of().parse(path);
        String name = model.thisClass().asInternalName().replace('/', '.');
        assertThat(name).startsWith(ROOT);
        for (var entry : model.constantPool()) {
          if (entry instanceof MemberRefEntry ref
              && jdbc(ref.owner().asInternalName().replace('/', '.'))
              && ref.name()
                  .stringValue()
                  .matches("(batchUpdate|update|execute(Large)?(Update|Batch)?)")) {
            writers.add(name.replaceFirst("\\$.*$", ""));
          }
        }
      }
    }
    assertThat(writers)
        .isNotEmpty()
        .isSubsetOf(
            ROOT + "asset.ReviewedModel",
            ROOT + "authentication.ViewerProvisioning",
            ROOT + "bootstrap.MaterialCatalogue",
            ROOT + "bootstrap.SeedConfiguration",
            ROOT + "bootstrap.joint.JointCatalogue",
            ROOT + "bootstrap.joint.JointSeed",
            ROOT + "bootstrap.station.StationWriter",
            ROOT + "geometry.DefinitionValidator",
            ROOT + "scene.SceneStore");
  }
}
