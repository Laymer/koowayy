import { LeaseCache } from './lease-cache';

describe('LeaseCache', () => {
  it('creates a value once and disposes it with the last lease', () => {
    const dispose = vi.fn();
    const create = vi.fn(() => ({}));
    const cache = new LeaseCache<object>(dispose);

    const first = cache.acquire('bolt', create);
    const second = cache.acquire('bolt', create);
    expect(second.value).toBe(first.value);
    expect(create).toHaveBeenCalledOnce();

    first.release();
    first.release();
    expect(dispose).not.toHaveBeenCalled();

    second.release();
    expect(dispose).toHaveBeenCalledExactlyOnceWith(first.value);
    expect(cache.size).toBe(0);
  });

  it('recreates a value after it was disposed', () => {
    const cache = new LeaseCache<object>(() => undefined);
    const first = cache.acquire('bolt', () => ({}));
    first.release();
    expect(cache.acquire('bolt', () => ({})).value).not.toBe(first.value);
  });

  it('does not disturb a replacement when a forgotten value is released', () => {
    const dispose = vi.fn();
    const cache = new LeaseCache<object>(dispose);
    const old = cache.acquire('bolt', () => ({}));
    cache.forget('bolt', old.value);
    const replacement = cache.acquire('bolt', () => ({}));

    old.release();

    expect(dispose).toHaveBeenCalledExactlyOnceWith(old.value);
    expect(cache.acquire('bolt', () => ({})).value).toBe(replacement.value);
  });
});
