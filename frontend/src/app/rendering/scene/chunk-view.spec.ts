import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { ModelGeometryProvider } from '../geometry/model-geometry-provider';
import { GeometryCache } from '../geometry/geometry-cache';
import { ProceduralGeometryProvider } from '../geometry/generators';
import { MaterialRegistry } from '../materials/material-registry';
import { jointChunk, jointManifest } from '../testing/joint-scene';
import { ChunkView } from './chunk-view';
import { InstanceBatch } from './instance-batch';

describe('ChunkView', () => {
  it.each([
    { level: 'L3', castShadow: true },
    { level: 'L4', castShadow: false },
  ] as const)('draws parts of level $level with shadows: $castShadow', async (example) => {
    const chunk = jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69');
    const view = await ChunkView.create(
      { ...chunk, chunk: { ...chunk.chunk, level: example.level } },
      {
        geometries: new GeometryCache([new ProceduralGeometryProvider()]),
        materials: new MaterialRegistry(),
      },
    );
    const meshes = view.batches.flatMap((batch) => batch.meshes);
    expect(meshes.length).toBeGreaterThan(0);
    expect(new Set(meshes.map(({ castShadow }) => castShadow))).toEqual(
      new Set([example.castShadow]),
    );
    view.dispose();
  });

  it.each([
    { indexed: false, normals: false },
    { indexed: true, normals: false },
    { indexed: false, normals: true },
    { indexed: true, normals: true },
  ])(
    'combines GLB triangles with indexed=$indexed and normals=$normals',
    async ({ indexed, normals }) => {
      // Two perpendicular faces share an edge. Without authored normals it must stay sharp.
      const faces = new BufferGeometry()
        .setAttribute(
          'position',
          new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], 3),
        )
        .setIndex([0, 1, 2, 0, 2, 3]);
      const geometry = indexed ? faces : faces.toNonIndexed();
      const authored = Array.from({ length: geometry.getAttribute('position').count }, () => [
        0, 1, 0,
      ]).flat();
      if (normals) geometry.setAttribute('normal', new Float32BufferAttribute(authored, 3));
      const material = new MeshStandardMaterial();
      const file = (await new GLTFExporter().parseAsync(new Mesh(geometry, material), {
        binary: true,
      })) as ArrayBuffer;
      geometry.dispose();
      if (!indexed) faces.dispose();
      material.dispose();

      const chunk = structuredClone(jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69'));
      const washer = Object.values(chunk.definitions).find(({ code }) => code === 'WA-M16');
      if (!washer) throw new Error('The joint has no washer');
      washer.geometry = {
        type: 'MODEL_FILE',
        url: '/api/v1/models/fc40d91c-9c31-45c5-9296-c134ab94b903',
      };
      const models = new ModelGeometryProvider(() => Promise.resolve(file));
      const geometries = new GeometryCache([models, new ProceduralGeometryProvider()]);
      const materials = new MaterialRegistry();
      const view = await ChunkView.create(chunk, { geometries, materials });
      expect(view.failedParts).toBe(0);
      expect(view.batches.flatMap((batch) => batch.parts)).toHaveLength(chunk.instances.length);
      const model = view.batches.find((batch) => batch.parts[0]?.definition.id === washer.id);
      const surface = model?.detailedGeometries[0];
      if (!surface) throw new Error('The GLB was not drawn');
      const actual = surface.getAttribute('normal');
      expect([...actual.array]).toEqual(
        normals ? authored : [0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0],
      );
      view.dispose();
      expect(geometries.size).toBe(0);
      expect(materials.size).toBe(0);
    },
  );

  it('releases all batches and proxies when building the combined mesh fails', async () => {
    const plant = '3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69';
    const chunk = { ...jointChunk(plant), proxies: jointManifest(plant).proxies };
    const geometries = new GeometryCache([new ProceduralGeometryProvider()]);
    const materials = new MaterialRegistry();
    const failure = new Error('Failed to prepare a shape');
    const shapes = vi.spyOn(InstanceBatch.prototype, 'shapes', 'get').mockImplementationOnce(() => {
      throw failure;
    });
    try {
      await expect(ChunkView.create(chunk, { geometries, materials })).rejects.toBe(failure);
      expect(geometries.size).toBe(0);
      expect(materials.size).toBe(0);
    } finally {
      shapes.mockRestore();
    }
  });

  it('reports failed parts without engineering codes or error details', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const chunk = structuredClone(jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69'));
    for (const definition of Object.values(chunk.definitions)) {
      if (definition.code === 'WA-M16') {
        definition.geometry = { type: 'GENERATED', generator: 'none', version: 1, parameters: {} };
      }
    }
    const view = await ChunkView.create(chunk, {
      geometries: new GeometryCache([new ProceduralGeometryProvider()]),
      materials: new MaterialRegistry(),
    });
    expect(view.failedParts).toBe(16);
    expect(report.mock.calls).toEqual([
      ['Some parts cannot be drawn because their geometry failed to load.'],
    ]);
    report.mockRestore();
    view.dispose();
  });

  it('draws the threads of bolts only while one of them is large enough to show them', async () => {
    const chunk = jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69');
    const geometries = new GeometryCache([new ProceduralGeometryProvider()]);
    const view = await ChunkView.create(
      { ...chunk, chunk: { ...chunk.chunk, level: 'L4' } },
      { geometries, materials: new MaterialRegistry() },
    );
    const bolts = view.batches.find(({ parts }) => {
      const geometry = parts[0]?.definition.geometry;
      return geometry?.type === 'GENERATED' && geometry.generator === 'hex-bolt';
    });
    const mesh = bolts?.meshes[0];
    if (!bolts || !mesh) throw new Error('The joint has no bolts');
    const triangles = () => (mesh.geometry.index?.count ?? 0) / 3;
    const [detailed] = bolts.detailedGeometries;
    const all = (detailed?.index?.count ?? 0) / 3;
    const nearest = mesh.boundingBox;

    expect(triangles()).toBeLessThan(all / 10);
    bolts.updateDetail(() => 59);
    expect(triangles()).toBeLessThan(all / 10);
    // The bounds of all bolts are near, but no bolt is.
    bolts.updateDetail((_, bounds) => (bounds === nearest ? 100 : 10));
    expect(triangles()).toBeLessThan(all / 10);
    bolts.updateDetail(() => 60);
    expect(mesh.geometry).toBe(detailed);
    bolts.updateDetail(() => 49);
    expect(mesh.geometry).toBe(detailed);
    bolts.updateDetail(() => 47);
    expect(triangles()).toBeLessThan(all / 10);

    view.dispose();
    await Promise.resolve();
    expect(geometries.size).toBe(0);
  });

  it('keeps both geometries inside the same bounds and releases both after a swap', async () => {
    const chunk = jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69');
    const geometries = new GeometryCache([new ProceduralGeometryProvider()]);
    const view = await ChunkView.create(
      { ...chunk, chunk: { ...chunk.chunk, level: 'L4' } },
      { geometries, materials: new MaterialRegistry() },
    );
    const geometriesOf = (batch: InstanceBatch) =>
      batch.shapes.flatMap(({ geometries: all }) => all);
    const retained = new Set(view.batches.flatMap(geometriesOf));
    // Two geometries for each of the five definitions.
    expect(retained.size).toBe(10);
    for (const batch of view.batches) {
      // Picking and culling use the bounds of the detailed geometry for both.
      const bounds = batch.detailedGeometries[0]?.boundingBox?.clone().expandByScalar(1e-6);
      for (const { boundingBox } of geometriesOf(batch)) {
        expect(boundingBox && bounds?.containsBox(boundingBox)).toBe(true);
      }
      batch.updateDetail(() => 100);
    }

    const disposed = new Set<unknown>();
    for (const geometry of retained) {
      geometry.addEventListener('dispose', () => disposed.add(geometry));
    }
    view.dispose();
    await Promise.resolve();
    expect(disposed).toEqual(retained);
    expect(geometries.size).toBe(0);
  });
});
