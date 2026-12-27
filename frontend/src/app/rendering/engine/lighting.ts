import {
  Box3,
  Camera,
  DirectionalLight,
  Frustum,
  HemisphereLight,
  Matrix4,
  Object3D,
  Scene,
  Vector3,
} from 'three';
import { boundingSphere } from '../camera/framing';

const KEY_DIRECTION = new Vector3(0.6, 1, 0.35).normalize();

/** Key light with shadows, and soft fill from the sky and floor. */
export class Lighting {
  private readonly key = new DirectionalLight(0xffffff, 2);
  private readonly fill = new HemisphereLight(0xdfe8ee, 0x3a3f44, 0.6);
  private readonly omitted: Box3[] = [];
  private readonly lastView = new Matrix4();
  private readonly projection = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly extent = new Box3();
  private readonly corner = new Vector3();
  private lowestReceiver = 0;
  private padding = 0;

  constructor(private readonly scene: Scene) {
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    scene.add(this.key, this.key.target, this.fill);
  }

  /** Fits the shadow volume tightly, because shadow resolution depends on its size. */
  fit(bounds: Box3): void {
    const { center, radius } = boundingSphere(bounds);
    this.key.target.position.copy(center);
    this.key.position.copy(center).addScaledVector(KEY_DIRECTION, radius * 2);
    const { camera } = this.key.shadow;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = radius * 0.5;
    camera.far = radius * 3.5;
    camera.updateProjectionMatrix();
    const texel = (radius * 2) / this.key.shadow.mapSize.x;
    this.key.shadow.normalBias = texel;
    this.lowestReceiver = bounds.min.y;
    // The normal offset plus the PCF radius and one texel of bilinear filtering on both axes.
    this.padding = this.key.shadow.normalBias + Math.SQRT2 * (this.key.shadow.radius + 1) * texel;
  }

  /** Reuse a map until an omitted shadow can reach the view or the scene changes. */
  updateCasters(camera: Camera, casters: ReadonlyMap<Object3D, Box3>, dirty: boolean): boolean {
    if (!dirty && !this.omitted.length) return false;
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!dirty && this.projection.equals(this.lastView)) return false;
    this.lastView.copy(this.projection);
    this.frustum.setFromProjectionMatrix(this.projection);
    if (!dirty && !this.omitted.some((bounds) => this.canReachView(bounds))) return false;

    this.omitted.length = 0;
    for (const [object, bounds] of casters) {
      object.castShadow = this.canReachView(bounds);
      if (!object.castShadow) this.omitted.push(bounds);
    }
    return true;
  }

  /** Sweep the padded box down the light rays to the lowest possible shadow receiver. */
  private canReachView(bounds: Box3): boolean {
    const box = this.extent.copy(bounds).expandByScalar(this.padding);
    const distance = (box.max.y - this.lowestReceiver) / KEY_DIRECTION.y;
    // The key is above and in positive X and Z, so the shadow reaches towards the minima.
    this.corner.copy(box.min).addScaledVector(KEY_DIRECTION, -distance);
    this.corner.y = this.lowestReceiver;
    return this.frustum.intersectsBox(box.expandByPoint(this.corner));
  }

  /** Estimated GPU memory. */
  get shadowBytes(): number {
    const { x, y } = this.key.shadow.mapSize;
    // Three.js allocates RGBA8 colour and 24 bit depth. We estimate four bytes for each,
    // because drivers usually pad the depth to 32 bits.
    return x * y * 8;
  }

  dispose(): void {
    this.scene.remove(this.key, this.key.target, this.fill);
    this.key.dispose();
    this.fill.dispose();
  }
}
