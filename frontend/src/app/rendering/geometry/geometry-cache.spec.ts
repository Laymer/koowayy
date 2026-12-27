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
  const file = { type: 'MODEL_FILE', url: '/api/v1/models/impeller' } as const;

  it('shares model leases across levels and lets just one consumer leave', async () => {
    const resolve = vi.fn<GeometryProvider['resolve']>();
    const cache = new GeometryCache([{ supports: () => true, resolve }]);
    const geometry = { primitives: [], bounds: new Box3(), attachments: [], dispose: vi.fn() };
    let finish: () => void = () => undefined;
    resolve.mockReturnValue(
      new Promise((done) => {
        finish = () => {
          done(geometry);
        };
      }),
    );
    const a = new AbortController();
    const b = new AbortController();
    const abandoned = cache.acquire(file, 2, a.signal);
    const needed = cache.acquire(file, 3, b.signal);
    a.abort();
    await expect(abandoned).rejects.toBe(a.signal.reason);
    await expect(cache.acquire(file, 4, a.signal)).rejects.toBe(a.signal.reason);
    const extra = cache.acquire(file, 4, b.signal);
    expect(resolve).toHaveBeenCalledOnce();
    expect(resolve.mock.calls[0]?.[2]?.aborted).toBe(false);
    finish();
    const [one, two] = await Promise.all([needed, extra]);
    expect(one.value).toBe(two.value);
    one.release();
    expect(cache.size).toBe(1);
    two.release();
    await Promise.resolve();
    expect(geometry.dispose).toHaveBeenCalledOnce();
    expect(cache.size).toBe(0);
  });

  it('aborts on the last cancellation and disposes a late result without disturbing a retry', async () => {
    const resolve = vi.fn<GeometryProvider['resolve']>();
    const cache = new GeometryCache([{ supports: () => true, resolve }]);
    const old = { primitives: [], bounds: new Box3(), attachments: [], dispose: vi.fn() };
    const fresh = { ...old, dispose: vi.fn() };
    let finish: () => void = () => undefined;
    resolve
      .mockReturnValueOnce(
        new Promise((done) => {
          finish = () => {
            done(old);
          };
        }),
      )
      .mockResolvedValue(fresh);
    const a = new AbortController();
    const b = new AbortController();
    const first = cache.acquire(file, 2, a.signal);
    const second = cache.acquire(file, 3, b.signal);
    const rejected = Promise.allSettled([first, second]);
    a.abort();
    expect(resolve.mock.calls[0]?.[2]?.aborted).toBe(false);
    b.abort();
    expect(resolve.mock.calls[0]?.[2]?.aborted).toBe(true);
    expect(cache.size).toBe(0);
    const retry = cache.acquire(file, 2);
    expect(resolve).toHaveBeenCalledTimes(2);
    const lease = await retry;
    expect(lease.value).toBe(fresh);
    expect(await rejected).toEqual([
      { status: 'rejected', reason: a.signal.reason as unknown },
      { status: 'rejected', reason: b.signal.reason as unknown },
    ]);
    finish();
    await vi.waitFor(() => {
      expect(old.dispose).toHaveBeenCalledOnce();
    });
    expect(cache.size).toBe(1);
    expect(fresh.dispose).not.toHaveBeenCalled();
    lease.release();
    await Promise.resolve();
    expect(fresh.dispose).toHaveBeenCalledOnce();
  });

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
