import {
  Box3,
  Box3Helper,
  BoxGeometry,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  Matrix4,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
} from 'three';

const COAT_BRIGHTNESS = 0.5;

/** Marks one object by drawing it again on top, so the original is never changed. */
export class Highlight {
  readonly object = new Group();
  private readonly material: MeshBasicMaterial | MeshStandardMaterial;
  private readonly color: Color;
  private readonly outline: Box3Helper;

  /**
   * A `tint` lets the original colour through. A `coat` replaces it with a lit surface: the colour is
   * the same on every part, and the shape stays visible.
   */
  constructor(color: string, style: 'tint' | 'coat') {
    this.color = new Color(color);
    // Pull the overlay slightly towards the camera to avoid flickering with the original. The coat
    // comes further, so that it covers the tint. An offset that depends on the slope (the factor)
    // would pull steep inner faces through the surface in front of them.
    const offset = style === 'tint' ? -32 : -64;
    const overlay = {
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: offset,
    };
    this.material =
      style === 'tint'
        ? new MeshBasicMaterial({
            ...overlay,
            color,
            opacity: 0.45,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
          })
        : new MeshStandardMaterial({
            ...overlay,
            // The lights of the scene would turn the full colour into a pale yellow.
            color: this.color.clone().multiplyScalar(COAT_BRIGHTNESS),
            roughness: 0.7,
          });
    this.outline = new Box3Helper(new Box3(), this.color);
    (this.outline.material as LineBasicMaterial).toneMapped = false;
  }

  /** One object for each way in which something can be marked. */
  get samples(): readonly Object3D[] {
    return [new InstancedMesh(new BoxGeometry(), this.material, 1), this.outline];
  }

  show(geometries: readonly BufferGeometry[], matrix: Matrix4): void {
    this.clear();
    for (const geometry of geometries) {
      // Match the part shader's order of transforms. Precomposing the camera
      // and world matrices on the CPU produces different depth values for
      // millimetre details hundreds of metres from the origin.
      const mesh = new InstancedMesh(geometry, this.material, 1);
      mesh.setMatrixAt(0, matrix);
      this.object.add(mesh);
    }
  }

  /** Draws the edges of a box, for assemblies whose parts are not all loaded. */
  showOutline(bounds: Box3): void {
    this.clear();
    this.outline.box.copy(bounds);
    this.object.add(this.outline);
  }

  clear(): void {
    for (const child of this.object.children) {
      if (child instanceof InstancedMesh) child.dispose();
    }
    this.object.clear();
  }

  dispose(): void {
    this.clear();
    this.object.removeFromParent();
    this.outline.dispose();
    this.material.dispose();
  }
}
