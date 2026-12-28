import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { Point } from './structure-builder';

/** Lights that come on one after another, in a scattered order that is the same every time. */
export class Lamps {
  private readonly mesh: InstancedMesh;

  constructor(group: Group, boxes: readonly { at: Point; size: Point }[], color: number) {
    this.mesh = new InstancedMesh(
      new BoxGeometry(),
      new MeshBasicMaterial({ color: new Color(color), toneMapped: false }),
      boxes.length,
    );
    const order = boxes.map((box, i) => ({ box, key: (i * 0.618034) % 1 }));
    order.sort((a, b) => a.key - b.key);
    const upright = new Quaternion();
    order.forEach(({ box }, i) => {
      const matrix = new Matrix4();
      this.mesh.setMatrixAt(
        i,
        matrix.compose(new Vector3(...box.at), upright, new Vector3(...box.size)),
      );
    });
    this.mesh.computeBoundingSphere();
    this.total = boxes.length;
    this.setShare(0);
    group.add(this.mesh);
  }

  private readonly total: number;

  /** @param share lit lamps, from 0 to 1 */
  setShare(share: number): boolean {
    const count = Math.round(this.total * Math.max(0, Math.min(1, share)));
    const changed = this.mesh.count !== count;
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    return changed;
  }

  get bytes(): number {
    return this.mesh.instanceMatrix.array.byteLength;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}
