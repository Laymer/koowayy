import { Material, SceneChunk, SceneInstance } from '../../core/contracts/api';
import { GeometryCache } from '../geometry/geometry-cache';
import { DetailLevel } from '../geometry/geometry-provider';
import { MaterialRegistry } from '../materials/material-registry';
import { InstanceBatch, ScenePart } from './instance-batch';

export interface SceneResources {
  readonly geometries: GeometryCache;
  readonly materials: MaterialRegistry;
}

const FALLBACK_MATERIAL = { baseColor: '#8a9299', metalness: 0.2, roughness: 0.7 };

export function materialDescriptor(material: Material | null | undefined) {
  return material
    ? {
        baseColor: material.baseColour,
        metalness: material.metalness,
        roughness: material.roughness,
      }
    : FALLBACK_MATERIAL;
}

/** Drawable content of one chunk. */
export class ChunkView {
  private constructor(
    readonly batches: readonly InstanceBatch[],
    /** Parts that cannot be drawn because their geometry failed. */
    readonly failedParts: number,
  ) {}

  /** A definition that cannot be resolved is skipped, so that it does not hide the others. */
  static async create(
    chunk: SceneChunk,
    { geometries, materials }: SceneResources,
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
          const geometry = await geometries.acquire(definition.geometry, level);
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
          );
        } catch (error) {
          console.error(`Cannot draw ${definition?.code ?? definitionId}`, error);
          failedParts += instances.length;
          return null;
        }
      }),
    );
    return new ChunkView(
      batches.filter((batch) => batch !== null),
      failedParts,
    );
  }

  dispose(): void {
    this.batches.forEach((batch) => {
      batch.dispose();
    });
  }
}
