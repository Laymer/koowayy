import { Box3, DirectionalLight, HemisphereLight, Scene, Vector3 } from 'three';
import { boundingSphere } from '../camera/framing';

const KEY_DIRECTION = new Vector3(0.6, 1, 0.35).normalize();

/** Key light with shadows, and soft fill from the sky and floor. */
export class Lighting {
  private readonly key = new DirectionalLight(0xffffff, 2);
  private readonly fill = new HemisphereLight(0xdfe8ee, 0x3a3f44, 0.6);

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
    this.key.shadow.normalBias = (radius * 2) / this.key.shadow.mapSize.x;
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
