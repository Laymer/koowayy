import { MeshStandardMaterial } from 'three';

/** Surfaces of the grid and the data centre, close to those of the plant. */
export class EnergyMaterials {
  readonly concrete = surface(0x8b9092, 0.95, 0);
  readonly asphalt = surface(0x3a4148, 0.95, 0);
  readonly steel = surface(0x8497a8, 0.5, 0.55);
  readonly conductor = surface(0x9aa3aa, 0.45, 0.7);
  readonly equipment = surface(0x3f8f92, 0.55, 0.2);
  readonly tank = surface(0x53687c, 0.6, 0.3);
  readonly insulator = surface(0x9c6b45, 0.5, 0);
  readonly building = surface(0x59646f, 0.85, 0);
  readonly hall = surface(0xc3ccd3, 0.7, 0.1);
  readonly dark = surface(0x20272d, 0.7, 0.2);

  dispose(): void {
    for (const material of Object.values(this) as MeshStandardMaterial[]) material.dispose();
  }
}

function surface(color: number, roughness: number, metalness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}
