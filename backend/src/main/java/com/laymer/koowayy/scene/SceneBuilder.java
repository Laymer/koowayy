package com.laymer.koowayy.scene;

import com.laymer.koowayy.catalogue.CatalogueQueries;
import com.laymer.koowayy.catalogue.CatalogueQueries.Material;
import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.reliability.EffectiveProbability;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import com.laymer.koowayy.scene.SceneMath.Point;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Compute and publish the assembly hierarchy and spatial chunks in the caller's preparation
 * transaction.
 */
public final class SceneBuilder {
  private final JdbcClient jdbc;
  private final JsonMapper json = JsonMapper.builder().build();

  public SceneBuilder(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  record Assembly(
      UUID id,
      String code,
      String name,
      String description,
      String assemblyType,
      int directChildCount,
      int descendantAssemblyCount,
      int descendantPartCount,
      double[] worldMatrix,
      Bounds bounds,
      JsonNode properties) {}

  record Instance(
      UUID id,
      UUID parentAssemblyId,
      UUID definitionId,
      String instanceCode,
      double[] worldMatrix,
      EffectiveProbability failureProbability,
      JsonNode properties) {}

  record Descriptor(
      UUID id,
      UUID assemblyId,
      Bounds bounds,
      double geometricErrorM,
      String level,
      int instanceCount) {}

  record Camera(Point position, Point target, double verticalFovDegrees) {}

  record Proxy(UUID assemblyId, UUID materialId, Bounds bounds) {}

  record Manifest(
      UUID plantId,
      long sceneRevision,
      Bounds bounds,
      Camera camera,
      List<Assembly> rootAssemblies,
      List<Proxy> proxies,
      List<Descriptor> rootChunks,
      List<Material> materials) {}

  record Chunk(
      UUID plantId,
      long sceneRevision,
      Descriptor chunk,
      List<Descriptor> children,
      List<Proxy> proxies,
      List<Assembly> assemblies,
      Map<UUID, Definition> definitions,
      List<Instance> instances,
      List<Material> materials) {}

  private static final class Summary {
    final UUID parent;
    final double[] world;
    int children;
    int assemblies;
    int parts;
    Bounds bounds;

    Summary(UUID parent, double[] world) {
      this.parent = parent;
      this.world = world;
    }

    void include(Bounds box) {
      bounds = bounds == null ? box : bounds.union(box);
    }
  }

  private static double[] local(ResultSet rs) throws SQLException {
    return SceneMath.local(
        rs.getDouble("position_x"),
        rs.getDouble("position_y"),
        rs.getDouble("position_z"),
        rs.getDouble("rotation_x"),
        rs.getDouble("rotation_y"),
        rs.getDouble("rotation_z"));
  }

  private enum Layout {
    STANDARD,
    CAMPUS,
    CITY
  }

  public void rebuild(UUID plant) {
    if (!TransactionSynchronizationManager.isActualTransactionActive()) {
      throw new IllegalStateException("Scene preparation requires a transaction");
    }
    long revision =
        jdbc.sql("SELECT scene_revision FROM plant WHERE id=? FOR UPDATE")
            .param(plant)
            .query(Long.class)
            .single();
    var catalogue = new CatalogueQueries(jdbc, json);
    Map<UUID, Definition> definitions = new LinkedHashMap<>();
    catalogue.plantDefinitions(plant).forEach(d -> definitions.put(d.id(), d));
    var materialIds =
        definitions.values().stream()
            .map(Definition::materialId)
            .collect(java.util.stream.Collectors.toSet());
    var materials =
        catalogue.materials().stream().filter(m -> materialIds.contains(m.id())).toList();

    var store = new SceneStore(jdbc, json);
    // A single grid marker (possibly on the last root) selects the layout
    // for every subtree. Read both markers before staging any chunks.
    record RootInfo(UUID id, boolean energyFlow, boolean cityGrid) {}
    var rootInfo =
        jdbc.sql(
                """
                SELECT id, jsonb_exists(properties, 'energyFlow') AS energy_flow,
                  jsonb_exists(properties, 'cityGrid') AS city_grid
                FROM assembly WHERE plant_id=? AND parent_assembly_id IS NULL ORDER BY sort_order,id
                """)
            .param(plant)
            .query((rs, row) ->
                new RootInfo(
                    rs.getObject("id", UUID.class),
                    rs.getBoolean("energy_flow"),
                    rs.getBoolean("city_grid")))
            .list();
    var layout =
        rootInfo.stream().anyMatch(RootInfo::cityGrid)
            ? Layout.CITY
            : rootInfo.stream().anyMatch(RootInfo::energyFlow) ? Layout.CAMPUS : Layout.STANDARD;
    var roots = new ArrayList<Assembly>();
    var proxies = new ArrayList<Proxy>();
    var descriptors = new ArrayList<Descriptor>();
    store.begin();
    for (var info : rootInfo) {
      // Only overview records survive the iteration. Stage each detailed subtree
      // in the caller's transaction before constructing the next one.
      var root =
          prepareRoot(
              plant,
              revision,
              info.id(),
              rootInfo.size() == 1,
              layout,
              definitions,
              materials,
              store);
      roots.add(root.assembly());
      proxies.addAll(root.proxies());
      descriptors.addAll(root.descriptors());
    }
    var bounds = roots.stream().map(Assembly::bounds).reduce(Bounds::union).orElseThrow();
    var used = proxies.stream().map(Proxy::materialId).collect(java.util.stream.Collectors.toSet());
    var overview = materials.stream().filter(m -> used.contains(m.id())).toList();
    store.finish(
        new Manifest(
            plant,
            revision,
            bounds,
            switch (layout) {
              case CITY -> cityView(bounds);
              case CAMPUS -> panorama(bounds);
              case STANDARD -> frame(bounds);
            },
            roots,
            proxies,
            descriptors,
            overview));
  }

  private record Root(Assembly assembly, List<Proxy> proxies, List<Descriptor> descriptors) {}

  private Root prepareRoot(
      UUID plant,
      long revision,
      UUID rootId,
      boolean singleRoot,
      Layout layout,
      Map<UUID, Definition> definitions,
      List<Material> materials,
      SceneStore store) {
    // Parents precede children. The reverse order then aggregates every subtree once.
    var tree = new LinkedHashMap<UUID, Summary>();
    jdbc.sql(
            """
            WITH RECURSIVE hierarchy AS (
              SELECT a.id,a.plant_id,a.parent_assembly_id,a.position_x,a.position_y,a.position_z,
                     a.rotation_x,a.rotation_y,a.rotation_z,0 AS depth
              FROM assembly a WHERE plant_id=? AND id=?
              UNION ALL
              SELECT a.id,a.plant_id,a.parent_assembly_id,a.position_x,a.position_y,a.position_z,
                     a.rotation_x,a.rotation_y,a.rotation_z,h.depth+1
              FROM assembly a JOIN hierarchy h
                ON a.plant_id=h.plant_id AND a.parent_assembly_id=h.id
            ) SELECT * FROM hierarchy ORDER BY depth,id
            """)
        .params(plant, rootId)
        .query(rs -> {
          UUID parent = rs.getObject("parent_assembly_id", UUID.class);
          double[] matrix = local(rs);
          if (parent != null) matrix = SceneMath.compose(tree.get(parent).world, matrix);
          tree.put(rs.getObject("id", UUID.class), new Summary(parent, matrix));
        });

    // Bind as one PostgreSQL array. Assembly IDs are unique across the installation.
    var ids = tree.keySet().toArray();
    Map<UUID, Bounds> boxes = new HashMap<>();
    List<Instance> parts =
        jdbc.sql(
                """
                SELECT * FROM part_instance
                WHERE plant_id=? AND parent_assembly_id=ANY(?) ORDER BY instance_code,id
                """)
            .params(plant, new SqlArrayValue("uuid", ids))
            .query((rs, row) -> {
              UUID id = rs.getObject("id", UUID.class);
              UUID parent = rs.getObject("parent_assembly_id", UUID.class);
              Definition definition = definitions.get(rs.getObject("definition_id", UUID.class));
              var summary = tree.get(parent);
              double[] world = SceneMath.compose(summary.world, local(rs));
              Bounds box = SceneMath.worldBounds(world, definition);
              boxes.put(id, box);
              summary.include(box);
              summary.parts++;
              var defaults = definition.defaultFailureProbability();
              var probability =
                  EffectiveProbability.resolve(
                      defaults.percent(),
                      defaults.period(),
                      rs.getBigDecimal("failure_percent_override"),
                      rs.getString("failure_period_override"));
              return new Instance(
                  id,
                  parent,
                  definition.id(),
                  rs.getString("instance_code"),
                  world,
                  probability,
                  json.readTree(rs.getString("properties")));
            })
            .list();
    for (var summary : new ArrayList<>(tree.values()).reversed()) {
      if (summary.parent == null) continue;
      Summary parent = tree.get(summary.parent);
      parent.children++;
      parent.assemblies += 1 + summary.assemblies;
      parent.parts += summary.parts;
      if (summary.bounds != null) parent.include(summary.bounds);
    }

    List<Assembly> assemblies =
        jdbc.sql("SELECT * FROM assembly WHERE plant_id=? AND id=ANY(?) ORDER BY sort_order,id")
            .params(plant, new SqlArrayValue("uuid", ids))
            .query((rs, row) -> {
              UUID id = rs.getObject("id", UUID.class);
              Summary s = tree.get(id);
              if (s.bounds == null) throw new IllegalStateException("Unbounded assembly " + id);
              return new Assembly(
                  id,
                  rs.getString("code"),
                  rs.getString("name"),
                  rs.getString("description"),
                  rs.getString("assembly_type"),
                  s.children,
                  s.assemblies,
                  s.parts,
                  s.world,
                  s.bounds,
                  json.readTree(rs.getString("properties")));
            })
            .list();
    var root = assemblies.stream().filter(a -> a.id().equals(rootId)).findFirst().orElseThrow();
    var parents = new HashMap<UUID, UUID>();
    tree.forEach((key, summary) -> parents.put(key, summary.parent));
    var partition =
        new ScenePartition(
            plant, revision, assemblies, parents, definitions, parts, materials, boxes);
    boolean standard = layout == Layout.STANDARD;
    var descriptors =
        standard
            ? partition.rootChunks(root, singleRoot)
            : partition.landmarks(root, layout == Layout.CITY);
    store.stage(plant, revision, descriptors, partition.chunks(), assemblies, boxes);
    return new Root(root, standard ? List.of(partition.proxy(root)) : List.of(), descriptors);
  }

  private static Camera cityView(Bounds bounds) {
    double span = bounds.max().x() - bounds.min().x();
    double x = (bounds.min().x() + bounds.max().x()) / 2;
    double z = (bounds.min().z() + bounds.max().z()) / 2;
    return new Camera(
        new Point(x + span * .19, span * .45, z + span * 1.10),
        new Point(x + span * .02, 0, z + span * .16),
        55);
  }

  private static Camera panorama(Bounds bounds) {
    var a = bounds.min();
    var b = bounds.max();
    double x = (a.x() + b.x()) / 2, z = (a.z() + b.z()) / 2;
    double span = b.x() - a.x();
    return new Camera(
        new Point(x + span * .07, span * .52, z + span * .52), new Point(x, 8, z), 55);
  }

  private static Camera frame(Bounds bounds) {
    Point a = bounds.min(), b = bounds.max();
    double x = (a.x() + b.x()) / 2, y = (a.y() + b.y()) / 2, z = (a.z() + b.z()) / 2;
    // Fit the enclosing sphere to a square viewport with a 6% margin. The viewer
    // moves further back for portrait layouts.
    double radius = Math.hypot(Math.hypot(b.x() - a.x(), b.y() - a.y()), b.z() - a.z()) / 2;
    double span = radius * 1.06 / (Math.sqrt(3) * Math.sin(Math.toRadians(55.0 / 2)));
    return new Camera(new Point(x + span, y + span, z + span), new Point(x, y, z), 55);
  }
}
