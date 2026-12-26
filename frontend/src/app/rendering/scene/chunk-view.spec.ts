import { GeometryCache } from '../geometry/geometry-cache';
import { ProceduralGeometryProvider } from '../geometry/generators';
import { MaterialRegistry } from '../materials/material-registry';
import { jointChunk } from '../testing/joint-scene';
import { ChunkView } from './chunk-view';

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
});
