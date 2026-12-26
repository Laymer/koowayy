import {
  Box3,
  Box3Helper,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
} from 'three';

/** Tints one object by drawing it again on top, so the original is never changed. */
export class Highlight {
  readonly object = new Group();
  private readonly material: MeshBasicMaterial;
  private readonly color: Color;
  private outline: Box3Helper | null = null;

  constructor(color: string, opacity: number) {
    this.color = new Color(color);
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

  /** Draws the edges of a box, for assemblies whose parts are not all loaded. */
  showOutline(bounds: Box3): void {
    this.clear();
    this.outline = new Box3Helper(bounds, this.color);
    (this.outline.material as LineBasicMaterial).toneMapped = false;
    this.object.add(this.outline);
  }

  clear(): void {
    this.outline?.dispose();
    this.outline = null;
    this.object.clear();
  }

  dispose(): void {
    this.clear();
    this.object.removeFromParent();
    this.material.dispose();
  }
}
