import { toError } from '../../shared/to-error';
import { Lease, LeaseCache } from '../lease-cache';
import {
  DetailLevel,
  GeometryDescriptor,
  GeometryProvider,
  ResolvedGeometry,
} from './geometry-provider';

interface Resolution {
  readonly pending: Promise<ResolvedGeometry>;
  readonly controller?: AbortController;
}

/** Resolves descriptors through the first supporting provider and shares equal results. */
export class GeometryCache {
  private readonly cache = new LeaseCache<Resolution>(({ pending, controller }) => {
    // The last lease owns cancellation. A parser already running may still return geometry.
    controller?.abort();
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
    signal?: AbortSignal,
  ): Promise<Lease<ResolvedGeometry>> {
    signal?.throwIfAborted();
    const key = geometryKey(descriptor, level);
    const lease = this.cache.acquire(key, () => {
      const controller = descriptor.type === 'MODEL_FILE' ? new AbortController() : undefined;
      return { controller, pending: this.resolve(descriptor, level, controller?.signal) };
    });
    try {
      const value =
        signal && lease.value.controller
          ? await waitForModel(lease, signal)
          : await lease.value.pending;
      signal?.throwIfAborted();
      return { value, release: lease.release };
    } catch (error) {
      // One cancelled consumer must not evict a model another chunk is still waiting for.
      if (!signal?.aborted) this.cache.forget(key, lease.value);
      lease.release();
      throw error;
    }
  }

  private async resolve(
    descriptor: GeometryDescriptor,
    level: DetailLevel,
    signal?: AbortSignal,
  ): Promise<ResolvedGeometry> {
    const provider = this.providers.find((candidate) => candidate.supports(descriptor));
    if (!provider) {
      throw new Error(
        descriptor.type === 'GENERATED'
          ? `Unsupported geometry generator: ${descriptor.generator} v${String(descriptor.version)}`
          : `Unsupported model file: ${descriptor.url}`,
      );
    }
    return provider.resolve(descriptor, level, signal);
  }
}

/** Give up this lease synchronously so an immediate retry never joins an abandoned request. */
function waitForModel(lease: Lease<Resolution>, signal: AbortSignal): Promise<ResolvedGeometry> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cancel = () => {
      lease.release();
      reject(toError(signal.reason));
    };
    signal.addEventListener('abort', cancel, { once: true });
    void lease.value.pending.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', cancel);
    });
  });
}

/** Equal descriptors give equal keys, regardless of parameter order. */
export function geometryKey(descriptor: GeometryDescriptor, level: DetailLevel): string {
  // Only generators vary their output with detail. A model file is identical at every level.
  if (descriptor.type === 'MODEL_FILE') return `model:${descriptor.url}`;
  return `${String(level)}:${canonicalJson(descriptor)}`;
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested !== null && typeof nested === 'object' && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : 1)))
      : nested,
  );
}
