import { BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial } from 'three';

/** Tints one object by drawing it again on top, so the original is never changed. */
export class Highlight {
  readonly object = new Group();
  private readonly material: MeshBasicMaterial;

  constructor(color: string, opacity: number) {
    this.material = new MeshBasicMaterial({
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      // Pull the overlay slightly towards the camera to avoid flickering with the original.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }

  show(geometries: readonly BufferGeometry[], matrix: Matrix4): void {
    this.clear();
    for (const geometry of geometries) {
      const mesh = new Mesh(geometry, this.material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(matrix);
      this.object.add(mesh);
    }
  }

  clear(): void {
    this.object.clear();
  }

  dispose(): void {
    this.clear();
    this.object.removeFromParent();
    this.material.dispose();
  }
}
