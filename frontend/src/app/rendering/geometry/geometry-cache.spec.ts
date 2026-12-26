import { Box3 } from 'three';
import { GeometryCache, geometryKey } from './geometry-cache';
import { GeometryDescriptor, GeometryProvider, ResolvedGeometry } from './geometry-provider';

const bolt = (parameters: Record<string, unknown>): GeometryDescriptor => ({
  type: 'GENERATED',
  generator: 'hex-bolt',
  version: 1,
  parameters,
});

function setup() {
  const dispose = vi.fn();
  const resolve = vi.fn<GeometryProvider['resolve']>(() =>
    Promise.resolve({
      primitives: [],
      bounds: new Box3(),
      attachments: [],
      dispose,
    } satisfies ResolvedGeometry),
  );
  const cache = new GeometryCache([
    { supports: (d) => d.type === 'GENERATED' && d.generator === 'hex-bolt', resolve },
  ]);
  return { cache, dispose, resolve };
}

describe('GeometryCache', () => {
  it('shares concurrent requests for equal descriptors', async () => {
    const { cache, dispose, resolve } = setup();
    const [first, second] = await Promise.all([
      cache.acquire(bolt({ diameterMm: 16, lengthMm: 80 }), 4),
      cache.acquire(bolt({ lengthMm: 80, diameterMm: 16 }), 4),
    ]);
    expect(resolve).toHaveBeenCalledOnce();
    expect(first.value).toBe(second.value);

    first.release();
    second.release();
    await Promise.resolve();
    expect(dispose).toHaveBeenCalledOnce();
    expect(cache.size).toBe(0);
  });

  it('separates parameters, versions and detail levels', () => {
    const base = bolt({ diameterMm: 16 });
    const keys = [
      geometryKey(base, 4),
      geometryKey(base, 3),
      geometryKey(bolt({ diameterMm: 20 }), 4),
      geometryKey({ ...base, version: 2 } as GeometryDescriptor, 4),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('retries after a failure', async () => {
    const { cache, resolve } = setup();
    resolve.mockRejectedValueOnce(new Error('broken'));
    await expect(cache.acquire(bolt({}), 4)).rejects.toThrow('broken');
    expect(cache.size).toBe(0);
    await expect(cache.acquire(bolt({}), 4)).resolves.toBeDefined();
  });

  it('rejects unsupported descriptors', async () => {
    const { cache } = setup();
    const unknown: GeometryDescriptor = {
      type: 'GENERATED',
      generator: 'warp-core',
      version: 1,
      parameters: {},
    };
    await expect(cache.acquire(unknown, 4)).rejects.toThrow('warp-core v1');
    await expect(cache.acquire({ type: 'MODEL_FILE', url: '/x' }, 4)).rejects.toThrow();
  });
});
