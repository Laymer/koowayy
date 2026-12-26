import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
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
