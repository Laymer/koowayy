import { MaterialRegistry } from './material-registry';

describe('MaterialRegistry', () => {
  it('shares equal appearances and disposes unused materials', () => {
    const registry = new MaterialRegistry();
    const steel = { baseColor: '#8A9299', metalness: 0.9, roughness: 0.4 };
    const first = registry.acquire(steel);
    const second = registry.acquire({ ...steel, baseColor: '#8a9299' });
    const rubber = registry.acquire({ baseColor: '#222222', metalness: 0, roughness: 0.95 });
    const disposed = vi.fn();
    first.value.addEventListener('dispose', disposed);

    expect(second.value).toBe(first.value);
    expect(rubber.value).not.toBe(first.value);
    expect(first.value.color.getHexString()).toBe('8a9299');

    first.release();
    expect(disposed).not.toHaveBeenCalled();
    second.release();
    expect(disposed).toHaveBeenCalledOnce();
    expect(registry.size).toBe(1);
  });
});
