import {
  Box3,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { boundingSphere } from '../camera/framing';

const KEY_DIRECTION = new Vector3(0.6, 1, 0.35).normalize();

export interface EnvironmentMap {
  readonly texture: Texture;
  /** Estimated GPU memory. */
  readonly bytes: number;
  dispose(): void;
}

/** Generates neutral reflections locally, so no external image is needed. */
export function createEnvironment(renderer: WebGLRenderer): EnvironmentMap {
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = generator.fromScene(room, 0.04);
  room.dispose();
  generator.dispose();
  return {
    texture: target.texture,
    bytes: cubeBytes(target.width, target.texture.mipmaps.length),
    dispose: () => {
      target.dispose();
    },
  };
}

/** Six faces per mip level, with four half precision numbers per pixel. */
function cubeBytes(size: number, levels: number): number {
  let bytes = 0;
  for (let level = 0; level < levels; level++) bytes += (size >> level) ** 2 * 6 * 8;
  return bytes;
}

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
