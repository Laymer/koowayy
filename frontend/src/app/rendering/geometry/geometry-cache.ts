import { Lease, LeaseCache } from '../lease-cache';
import {
  DetailLevel,
  GeometryDescriptor,
  GeometryProvider,
  ResolvedGeometry,
} from './geometry-provider';

/** Resolves descriptors through the first supporting provider and shares equal results. */
export class GeometryCache {
  private readonly cache = new LeaseCache<Promise<ResolvedGeometry>>((pending) => {
    pending.then(
      (geometry) => {
        geometry.dispose();
      },
      () => undefined, // A failed resolution has nothing to dispose; acquire() reports it.
    );
  });

  constructor(private readonly providers: readonly GeometryProvider[]) {}

  get size(): number {
    return this.cache.size;
  }

  async acquire(
    descriptor: GeometryDescriptor,
    level: DetailLevel,
  ): Promise<Lease<ResolvedGeometry>> {
    const key = geometryKey(descriptor, level);
    const lease = this.cache.acquire(key, () => this.resolve(descriptor, level));
    try {
      return { value: await lease.value, release: lease.release };
    } catch (error) {
      // Allow a later retry instead of caching the failure.
      this.cache.forget(key, lease.value);
      lease.release();
      throw error;
    }
  }

  private async resolve(
    descriptor: GeometryDescriptor,
    level: DetailLevel,
  ): Promise<ResolvedGeometry> {
    const provider = this.providers.find((candidate) => candidate.supports(descriptor));
    if (!provider) {
      throw new Error(
        descriptor.type === 'GENERATED'
          ? `Unsupported geometry generator: ${descriptor.generator} v${String(descriptor.version)}`
          : `Unsupported model file: ${descriptor.url}`,
      );
    }
    return provider.resolve(descriptor, level);
  }
}

/** Equal descriptors give equal keys, regardless of parameter order. */
export function geometryKey(descriptor: GeometryDescriptor, level: DetailLevel): string {
  return `${String(level)}:${canonicalJson(descriptor)}`;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested !== null && typeof nested === 'object' && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : 1)))
      : nested,
  );
}
