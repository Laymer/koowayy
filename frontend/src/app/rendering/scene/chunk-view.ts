import { SceneChunk, SceneInstance } from '../../core/contracts/api';
import { GeometryCache } from '../geometry/geometry-cache';
import { DetailLevel } from '../geometry/geometry-provider';
import { MaterialRegistry, materialDescriptor } from '../materials/material-registry';
import { CombinedMesh } from './combined-mesh';
import { InstanceBatch, ScenePart } from './instance-batch';
import { ProxyLayer } from './proxy-layer';

/** Level of fasteners, which have details that can only be seen from nearby. */
const FASTENER_LEVEL = 4;
const SIMPLER_LEVEL = 2;

export interface SceneResources {
  readonly geometries: GeometryCache;
  readonly materials: MaterialRegistry;
}

/** Drawable content of one chunk. */
export class ChunkView {
  /** Draws all batches. */
  readonly object: CombinedMesh;

  private constructor(
    readonly chunk: SceneChunk,
    readonly batches: readonly InstanceBatch[],
    /** Boxes for the assemblies of the child chunks. */
    readonly proxies: ProxyLayer,
    /** Parts that cannot be drawn because their geometry failed. */
    readonly failedParts: number,
  ) {
    try {
      this.object = new CombinedMesh(batches.flatMap(({ shapes }) => shapes));
    } catch (error) {
      this.releaseSources();
      throw error;
    }
  }

  /** A definition that cannot be resolved is skipped, so that it does not hide the others. */
  static async create(
    chunk: SceneChunk,
    { geometries, materials }: SceneResources,
    signal?: AbortSignal,
  ): Promise<ChunkView> {
    const level = Number(chunk.chunk.level.slice(1)) as DetailLevel;
    const materialsById = new Map(chunk.materials.map((material) => [material.id, material]));
    const assembliesById = new Map(chunk.assemblies.map((assembly) => [assembly.id, assembly]));
    const byDefinition = new Map<string, SceneInstance[]>();
    for (const instance of chunk.instances) {
      const group = byDefinition.get(instance.definitionId);
      if (group) group.push(instance);
      else byDefinition.set(instance.definitionId, [instance]);
    }

    let failedParts = 0;
    const batches = await Promise.all(
      Array.from(byDefinition, async ([definitionId, instances]) => {
        const definition = chunk.definitions[definitionId];
        try {
          if (!definition) throw new Error(`Missing definition ${definitionId}`);
          const geometry = await geometries.acquire(definition.geometry, level, signal);
          const simpler =
            level === FASTENER_LEVEL && definition.geometry.type === 'GENERATED'
              ? await geometries
                  .acquire(definition.geometry, SIMPLER_LEVEL, signal)
                  .catch((error: unknown) => {
                    geometry.release();
                    throw error;
                  })
              : null;
          const material = materialsById.get(definition.materialId) ?? null;
          const parts = instances.map((instance): ScenePart => ({
            instance,
            definition,
            assembly: assembliesById.get(instance.parentAssemblyId) ?? null,
          }));
          return new InstanceBatch(
            parts,
            instances.map(({ worldMatrix }) => worldMatrix),
            geometry,
            materials.acquire(materialDescriptor(material)),
            // Shadows of fasteners are too small to see, but would double the triangles to draw.
            level < FASTENER_LEVEL,
            simpler,
          );
        } catch {
          if (signal?.aborted) return null;
          // Engineering codes and error details must not appear in logs.
          console.error('Some parts cannot be drawn because their geometry failed to load.');
          failedParts += instances.length;
          return null;
        }
      }),
    );
    if (signal?.aborted) {
      for (const batch of batches) batch?.dispose();
      signal.throwIfAborted();
    }
    return new ChunkView(
      chunk,
      batches.filter((batch) => batch !== null),
      new ProxyLayer(chunk, materials),
      failedParts,
    );
  }

  dispose(): void {
    this.object.dispose();
    this.releaseSources();
  }

  private releaseSources(): void {
    this.proxies.dispose();
    this.batches.forEach((batch) => {
      batch.dispose();
    });
  }
}
