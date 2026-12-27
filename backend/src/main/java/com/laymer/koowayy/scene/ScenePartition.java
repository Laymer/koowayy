package com.laymer.koowayy.scene;

import com.laymer.koowayy.catalogue.CatalogueQueries.Material;
import com.laymer.koowayy.catalogue.Definition;
import com.laymer.koowayy.scene.SceneBuilder.*;
import com.laymer.koowayy.scene.SceneMath.Bounds;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Additive scene tree. A proxy covers an entire assembly, while fine detail has no proxy. */
final class ScenePartition {
  private static final int CAPACITY = 512;
  private static final Set<String> HARDWARE =
      Set.of("hex-bolt", "hex-nut", "washer", "socket-screw", "threaded-rod");
  private final UUID plant;
  private final long revision;
  private final Map<UUID, Definition> catalogue;
  private final List<Material> materials;
  private final Map<UUID, Bounds> boxes;
  private final Map<UUID, Assembly> assemblies = new HashMap<>();
  private final Map<UUID, List<Assembly>> children = new HashMap<>();
  private final Map<UUID, List<Instance>> direct = new HashMap<>();
  private final List<Chunk> chunks = new ArrayList<>();

  ScenePartition(
      UUID plant,
      long revision,
      List<Assembly> nodes,
      Map<UUID, UUID> parents,
      Map<UUID, Definition> catalogue,
      List<Instance> instances,
      List<Material> materials,
      Map<UUID, Bounds> boxes) {
    this.plant = plant;
    this.revision = revision;
    this.catalogue = catalogue;
    this.materials = materials;
    this.boxes = boxes;
    for (var a : nodes) {
      assemblies.put(a.id(), a);
      children.computeIfAbsent(parents.get(a.id()), k -> new ArrayList<>()).add(a);
    }
    for (var part : instances)
      direct.computeIfAbsent(part.parentAssemblyId(), k -> new ArrayList<>()).add(part);
  }

  List<Chunk> chunks() {
    return List.copyOf(chunks);
  }

  Manifest manifest(List<Assembly> roots, Bounds bounds, Camera camera) {
    var descriptors = new ArrayList<Descriptor>();
    var proxies = new ArrayList<Proxy>();
    boolean city = roots.stream().anyMatch(a -> a.properties().has("cityGrid"));
    boolean campus = roots.stream().anyMatch(a -> a.properties().has("energyFlow"));
    for (var root : roots) {
      if (campus || city) {
        descriptors.addAll(landmarks(root, city));
        continue;
      }
      proxies.add(proxy(root));
      descriptors.addAll(group(root, roots.size() == 1 && root.descendantPartCount() <= CAPACITY));
    }
    return new Manifest(
        plant,
        revision,
        bounds,
        camera,
        roots,
        proxies,
        descriptors,
        usedMaterials(proxies, List.of()));
  }

  /**
   * Wide sites need visible silhouettes even when the individual buildings are small. Keep actual
   * large objects resident and add fittings and fasteners by projected size.
   */
  private List<Descriptor> landmarks(Assembly root, boolean city) {
    int start = chunks.size();
    var major = new ArrayList<Instance>();
    var childrenDescriptors = new ArrayList<Descriptor>();
    for (var area : children.getOrDefault(root.id(), List.of())) {
      var members = new ArrayList<Instance>();
      collect(area, members);
      var equipment = new ArrayList<Instance>();
      var hardware = new ArrayList<Instance>();
      for (var part : members) {
        var definition = catalogue.get(part.definitionId());
        var size = definition.dimensionsMm();
        var longest =
            Math.max(
                size.length().doubleValue(),
                Math.max(size.width().doubleValue(), size.height().doubleValue()));
        if (city
            ? definition.code().startsWith("HC-L2-")
            : longest >= 3200
                || (longest >= 2000
                    && definition.geometry() instanceof Definition.GeneratedGeometry g
                    && g.generator().equals("box-enclosure"))) major.add(part);
        else if (definition.geometry() instanceof Definition.GeneratedGeometry g
            && HARDWARE.contains(g.generator())) hardware.add(part);
        else equipment.add(part);
      }
      int before = chunks.size();
      var detail = sections(area, "L4", hardware, List.of(), 0, before);
      childrenDescriptors.addAll(
          equipment.isEmpty() ? detail : sections(area, "L3", equipment, detail, 0.07, before));
    }
    major.addAll(direct.getOrDefault(root.id(), List.of()));
    return sections(root, "L2", major, childrenDescriptors, city ? 5.0 : 1.0, start);
  }

  private List<Descriptor> sections(
      Assembly owner,
      String level,
      List<Instance> parts,
      List<Descriptor> children,
      double error,
      int start) {
    var groups = new ArrayList<List<Instance>>();
    split(parts, groups);
    if (groups.isEmpty() && !children.isEmpty()) groups.add(List.of());
    var result = new ArrayList<Descriptor>();
    for (int i = 0; i < groups.size(); i++) {
      var item =
          chunk(
              owner,
              level,
              i,
              groups.get(i),
              i == 0 ? children : List.of(),
              List.of(),
              i == 0 && !children.isEmpty() ? error : 0);
      chunks.add(start + i, item);
      result.add(item.chunk());
    }
    return result;
  }

  private Proxy proxy(Assembly assembly) {
    Assembly node = assembly;
    while (!direct.containsKey(node.id())) node = children.get(node.id()).getFirst();
    var definition = catalogue.get(direct.get(node.id()).getFirst().definitionId());
    return new Proxy(assembly.id(), definition.materialId(), assembly.bounds());
  }

  private void collect(Assembly node, List<Instance> parts) {
    parts.addAll(direct.getOrDefault(node.id(), List.of()));
    for (var child : children.getOrDefault(node.id(), List.of())) collect(child, parts);
  }

  /**
   * Keep small assemblies together. A large system delegates heavy subtrees to their own proxies.
   */
  private List<Descriptor> group(Assembly node, boolean single) {
    int start = chunks.size();
    var owned = new ArrayList<>(direct.getOrDefault(node.id(), List.of()));
    var descendants = new ArrayList<Descriptor>();
    var proxies = new ArrayList<Proxy>();
    for (var child : children.getOrDefault(node.id(), List.of())) {
      if (!single
          && (child.descendantPartCount() > CAPACITY
              || node.descendantPartCount() > 4 * CAPACITY && child.descendantPartCount() >= 256)) {
        proxies.add(proxy(child));
        descendants.addAll(group(child, false));
      } else collect(child, owned);
    }

    var detail = new ArrayList<Instance>();
    if (!single)
      owned.removeIf(part -> {
        var geometry = catalogue.get(part.definitionId()).geometry();
        if (geometry instanceof Definition.GeneratedGeometry g
            && HARDWARE.contains(g.generator())) {
          detail.add(part);
          return true;
        }
        return false;
      });
    if (owned.isEmpty() && proxies.isEmpty()) {
      owned.addAll(detail);
      detail.clear();
    }
    double error = 0;
    for (var part : detail) {
      var size = catalogue.get(part.definitionId()).dimensionsMm();
      error =
          Math.max(error, Math.max(size.length().doubleValue(), size.width().doubleValue()) / 1000);
    }
    var fine = new ArrayList<List<Instance>>();
    split(detail, fine);
    int index = 0;
    for (var members : fine) {
      var child = chunk(node, "L4", index++, members, List.of(), List.of(), 0);
      chunks.add(child);
      descendants.add(child.chunk());
    }

    var sections = new ArrayList<List<Instance>>();
    split(owned, sections);
    if (sections.isEmpty()) sections.add(List.of());
    var descriptors = new ArrayList<Descriptor>();
    for (int i = 0; i < sections.size(); i++) {
      var branch =
          chunk(
              node,
              single ? "L3" : sections.get(i).isEmpty() ? "L1" : "L2",
              i,
              sections.get(i),
              i == 0 ? descendants : List.of(),
              i == 0 ? proxies : List.of(),
              i == 0 ? error : 0);
      chunks.add(start + i, branch);
      descriptors.add(branch.chunk());
    }
    return descriptors;
  }

  private Chunk chunk(
      Assembly node,
      String level,
      int index,
      List<Instance> members,
      List<Descriptor> descendants,
      List<Proxy> proxies,
      double error) {
    var ids = new LinkedHashSet<UUID>();
    ids.add(node.id());
    for (var proxy : proxies) ids.add(proxy.assemblyId());
    Map<UUID, Definition> definitions = new LinkedHashMap<>();
    Bounds bounds = null;
    for (var part : members) {
      ids.add(part.parentAssemblyId());
      definitions.put(part.definitionId(), catalogue.get(part.definitionId()));
      var box = boxes.get(part.id());
      bounds = bounds == null ? box : bounds.union(box);
    }
    for (var child : descendants)
      bounds = bounds == null ? child.bounds() : bounds.union(child.bounds());
    var uuid =
        UUID.nameUUIDFromBytes(
            (plant + "/" + node.id() + "/" + level + "/" + index).getBytes(StandardCharsets.UTF_8));
    var descriptor =
        new Descriptor(
            uuid, node.id(), Objects.requireNonNull(bounds), error, level, members.size());
    return new Chunk(
        plant,
        revision,
        descriptor,
        descendants,
        proxies,
        ids.stream().map(assemblies::get).toList(),
        definitions,
        members,
        usedMaterials(proxies, definitions.values()));
  }

  private List<Material> usedMaterials(List<Proxy> proxies, Collection<Definition> definitions) {
    var needed = new HashSet<UUID>();
    for (var proxy : proxies) needed.add(proxy.materialId());
    for (var definition : definitions) needed.add(definition.materialId());
    return materials.stream().filter(m -> needed.contains(m.id())).toList();
  }

  /** Median cuts on the widest world axis keep leaves balanced even for unevenly spaced bolts. */
  private void split(List<Instance> members, List<List<Instance>> out) {
    if (members.isEmpty()) return;
    if (members.size() <= CAPACITY) {
      out.add(List.copyOf(members));
      return;
    }
    var box = members.stream().map(i -> boxes.get(i.id())).reduce(Bounds::union).orElseThrow();
    double x = box.max().x() - box.min().x(),
        y = box.max().y() - box.min().y(),
        z = box.max().z() - box.min().z();
    int axis = x >= y && x >= z ? 12 : y >= z ? 13 : 14;
    members.sort(
        Comparator.comparingDouble((Instance i) -> i.worldMatrix()[axis])
            .thenComparing(Instance::id));
    int mid = members.size() / 2;
    split(members.subList(0, mid), out);
    split(members.subList(mid, members.size()), out);
  }
}
