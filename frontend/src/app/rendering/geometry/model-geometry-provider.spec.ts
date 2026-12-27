import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GeometryCache } from './geometry-cache';
import { ModelGeometryProvider } from './model-geometry-provider';

const URL = '/api/v1/models/fc40d91c-9c31-45c5-9296-c134ab94b903';

/** Two boxes in a scaled group, so that node transforms matter. */
async function glb(): Promise<ArrayBuffer> {
  const group = new Group();
  group.scale.setScalar(0.5);
  [0, 4].forEach((x, i) => {
    const mesh = new Mesh(
      new BoxGeometry(2, 2, 2),
      new MeshStandardMaterial({ color: i === 0 ? 'red' : 'blue' }),
    );
    mesh.position.x = x;
    group.add(mesh);
  });
  return (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer;
}

describe('ModelGeometryProvider', () => {
  it('reads every primitive in the coordinates of the part', async () => {
    const file = await glb();
    const provider = new ModelGeometryProvider(() => Promise.resolve(file));
    const resolved = await provider.resolve({ type: 'MODEL_FILE', url: URL });
    expect(resolved.primitives).toHaveLength(2);
    expect(resolved.bounds.getSize(new Vector3()).toArray()).toEqual([3, 1, 1]);
    resolved.dispose();
  });

  it.each([
    { indexed: false, normals: false },
    { indexed: true, normals: false },
    { indexed: false, normals: true },
    { indexed: true, normals: true },
  ])(
    'keeps mirrored and ordinary copies front-facing with indexed=$indexed and normals=$normals',
    async ({ indexed, normals }) => {
      const quad = new BufferGeometry()
        .setAttribute(
          'position',
          new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3),
        )
        .setIndex([0, 1, 2, 0, 2, 3]);
      if (normals) {
        // Deliberately tilted to distinguish the authored normals from face normals.
        quad.setAttribute(
          'normal',
          new Float32BufferAttribute(Array.from({ length: 4 }, () => [0.6, 0, 0.8]).flat(), 3),
        );
      }
      const source = indexed ? quad : quad.toNonIndexed();
      const material = new MeshStandardMaterial();
      // A mirrored parent and an ordinary sibling share both the geometry and the material.
      const mirror = new Group();
      mirror.scale.x = -1;
      mirror.add(new Mesh(source, material));
      const root = new Group().add(mirror, new Mesh(source, material));
      const file = (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
      const provider = new ModelGeometryProvider(() => Promise.resolve(file));
      const resolved = await provider.resolve({ type: 'MODEL_FILE', url: URL });
      expect(resolved.primitives).toHaveLength(2);
      for (const [i, { geometry }] of resolved.primitives.entries()) {
        const side = i === 0 ? -1 : 1;
        const mesh = new Mesh(geometry, material);
        for (const x of [0.25, 0.75]) {
          const front = new Raycaster(new Vector3(side * x, 0.5, 1), new Vector3(0, 0, -1));
          const back = new Raycaster(new Vector3(side * x, 0.5, -1), new Vector3(0, 0, 1));
          expect(front.intersectObject(mesh)).toHaveLength(1);
          expect(back.intersectObject(mesh)).toHaveLength(0);
        }
        const normal = geometry.getAttribute('normal');
        for (let vertex = 0; vertex < normal.count; vertex++) {
          expect(normal.getX(vertex)).toBeCloseTo(normals ? side * 0.6 : 0);
          expect(normal.getZ(vertex)).toBeCloseTo(normals ? 0.8 : 1);
        }
      }
      resolved.dispose();
      source.dispose();
      if (!indexed) quad.dispose();
      material.dispose();
    },
  );

  it.each([
    'https://example.com/model.glb',
    '//example.com/api/v1/models/a',
    '/api/v1/models/../auth/me',
    '/api/v1/plants',
  ])('refuses the address %s without a request', async (url) => {
    const download = vi.fn();
    await expect(
      new ModelGeometryProvider(download).resolve({ type: 'MODEL_FILE', url }),
    ).rejects.toThrow('Unsupported');
    expect(download).not.toHaveBeenCalled();
  });

  it('rejects a damaged file and can load it again later', async () => {
    const good = await glb();
    const download = vi
      .fn<() => Promise<ArrayBuffer>>()
      .mockResolvedValueOnce(new ArrayBuffer(8))
      .mockResolvedValue(good);
    const cache = new GeometryCache([new ModelGeometryProvider(download)]);
    const descriptor = { type: 'MODEL_FILE', url: URL } as const;
    await expect(cache.acquire(descriptor, 4)).rejects.toThrow();

    const [first, second] = await Promise.all([
      cache.acquire(descriptor, 4),
      cache.acquire(descriptor, 4),
    ]);
    expect(first.value).toBe(second.value);
    expect(download).toHaveBeenCalledTimes(2);
    first.release();
    second.release();
    expect(cache.size).toBe(0);
  });
});
