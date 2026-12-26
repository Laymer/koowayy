import { Material as CatalogueMaterial } from '../../core/contracts/api';
import { MeshStandardMaterial } from 'three';
import { MIN_ROUGHNESS } from '../engine/environment';
import { Lease, LeaseCache } from '../lease-cache';

export interface MaterialDescriptor {
  /** CSS hexadecimal colour, such as #8a9299. */
  readonly baseColor: string;
  readonly metalness: number;
  readonly roughness: number;
}

/** Shares physically based materials between definitions with the same appearance. */
export class MaterialRegistry {
  private readonly cache = new LeaseCache<MeshStandardMaterial>((material) => {
    material.dispose();
  });

  get size(): number {
    return this.cache.size;
  }

  acquire(descriptor: MaterialDescriptor): Lease<MeshStandardMaterial> {
    const { baseColor, metalness } = descriptor;
    const roughness = Math.max(descriptor.roughness, MIN_ROUGHNESS);
    const key = `${baseColor.toLowerCase()}|${String(metalness)}|${String(roughness)}`;
    return this.cache.acquire(
      key,
      () => new MeshStandardMaterial({ color: baseColor, metalness, roughness }),
    );
  }
}

const FALLBACK_MATERIAL = { baseColor: '#8a9299', metalness: 0.2, roughness: 0.7 };

export function materialDescriptor(material: CatalogueMaterial | null | undefined) {
  return material
    ? {
        baseColor: material.baseColour,
        metalness: material.metalness,
        roughness: material.roughness,
      }
    : FALLBACK_MATERIAL;
}
