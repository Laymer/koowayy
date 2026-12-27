import {
  Box3,
  Camera,
  DirectionalLight,
  Frustum,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Object3D,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { boundingSphere } from '../camera/framing';

// Limit the number of depth clears when many chunks change on the same frame.
const MAX_REGIONS = 24;
const KEY_DIRECTION = new Vector3(0.6, 1, 0.35).normalize();

/** A chunk and the original shadow casters drawn together inside it. */
export interface ShadowGroup {
  readonly bounds: Box3;
  readonly batches: { readonly mesh: Object3D; readonly bounds: Box3 }[];
}

/** Static mesh bounds remain valid until the chunk or proxy leaves the scene. */
export class ShadowCasters extends Map<Object3D, ShadowGroup> {
  readonly changes = new Set<Box3>();
  unbounded = false;
  separateRegions = false;

  /** Once Three has cleared the first region, draw across all cleared regions in one pass. */
  readonly beforeShadow = (renderer: WebGLRenderer): void => {
    if (!this.separateRegions) return;
    this.separateRegions = false;
    renderer.state.setScissorTest(false);
  };
}

/** Key light with shadows, and soft fill from the sky and floor. */
export class Lighting {
  private readonly key = new DirectionalLight(0xffffff, 2);
  private readonly fill = new HemisphereLight(0xdfe8ee, 0x3a3f44, 0.6);
  private readonly omitted: Box3[] = [];
  private readonly fitted = new Box3();
  private readonly regions: Box3[] = [];
  private readonly scissor = new Vector4();
  private invalid = true;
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
    if (bounds.equals(this.fitted)) return;
    this.fitted.copy(bounds);
    this.invalidate();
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

  /** A restored graphics context has no depth data, even at the same light position. */
  invalidate(): void {
    this.invalid = true;
  }

  /** Reuse a map until an omitted shadow can reach the view or the scene changes. */
  updateCasters(
    camera: Camera,
    casters: ShadowCasters,
    dirty: boolean,
    renderer?: WebGLRenderer,
  ): boolean {
    dirty ||= this.invalid || casters.unbounded || casters.changes.size > 0;
    if (!dirty && !this.omitted.length) return false;
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!dirty && this.projection.equals(this.lastView)) return false;
    this.lastView.copy(this.projection);
    this.frustum.setFromProjectionMatrix(this.projection);
    for (const bounds of this.omitted) {
      if (this.canReachView(bounds)) casters.changes.add(bounds);
    }
    if (!dirty && !casters.changes.size) return false;

    const partial = this.limitUpdate(casters, renderer);
    this.invalid = casters.unbounded = false;
    casters.changes.clear();
    this.omitted.length = 0;
    for (const [object, group] of casters) {
      // Even outside the update region, remember batches that still need to re-enter.
      const reachable = this.updateCaster(object, group.bounds, partial);
      if (!reachable || group.batches.length < 2) continue;
      for (const { mesh, bounds } of group.batches) this.updateCaster(mesh, bounds, partial);
    }
    return true;
  }

  /** Preserve depth in gaps between changes, even when they span the whole screen. */
  private limitUpdate(casters: ShadowCasters, renderer?: WebGLRenderer): boolean {
    casters.separateRegions = false;
    const { map, matrix } = this.key.shadow;
    if (!map) return false;
    map.scissorTest = !this.invalid && !casters.unbounded && casters.changes.size > 0;
    if (!map.scissorTest) return false;

    const { width, height } = map;
    this.regions.length = 0;
    for (const bounds of casters.changes) {
      const box = this.extent.copy(bounds).applyMatrix4(matrix);
      const { min, max } = box;
      // Round outwards and allow one texel for float precision at each edge.
      min.set(
        MathUtils.clamp(Math.floor(min.x * width) - 1, 0, width),
        MathUtils.clamp(Math.floor(min.y * height) - 1, 0, height),
        -Infinity,
      );
      max.set(
        MathUtils.clamp(Math.ceil(max.x * width) + 1, 0, width),
        MathUtils.clamp(Math.ceil(max.y * height) + 1, 0, height),
        Infinity,
      );
      this.addRegion(box, renderer && map instanceof WebGLRenderTarget ? MAX_REGIONS : 1);
    }

    // Three clears the first rectangle when binding the shadow target. Clear the
    // others here, even if the last visible caster was removed on this frame.
    const [first] = this.regions;
    if (first) this.rectangle(first, map.scissor);
    if (renderer && map instanceof WebGLRenderTarget && this.regions.length > 1) {
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(map);
      try {
        for (const region of this.regions) {
          if (region === first) continue;
          renderer.state.scissor(this.rectangle(region, this.scissor));
          renderer.clearDepth();
        }
      } finally {
        renderer.setRenderTarget(previous);
      }
      casters.separateRegions = true;
    }
    // Test all depths in normalized shadow coordinates, including the margin.
    for (const { min, max } of this.regions) {
      min.set((min.x - 1) / width, (min.y - 1) / height, -Infinity);
      max.set((max.x + 1) / width, (max.y + 1) / height, Infinity);
    }
    return true;
  }

  /** Merge nearby rectangles only if their union costs no extra area or all slots are used. */
  private addRegion(box: Box3, limit: number): void {
    let best: Box3 | undefined;
    let cost = Infinity;
    for (const region of this.regions) {
      const width = Math.max(box.max.x, region.max.x) - Math.min(box.min.x, region.min.x);
      const height = Math.max(box.max.y, region.max.y) - Math.min(box.min.y, region.min.y);
      const extra = width * height - (region.max.x - region.min.x) * (region.max.y - region.min.y);
      if (extra < cost) {
        best = region;
        cost = extra;
      }
    }
    const area = (box.max.x - box.min.x) * (box.max.y - box.min.y);
    if (best && (cost <= area || this.regions.length >= limit)) best.union(box);
    else this.regions.push(box.clone());
  }

  private rectangle({ min, max }: Box3, target: Vector4): Vector4 {
    return target.set(min.x, min.y, max.x - min.x, max.y - min.y);
  }

  private updateCaster(object: Object3D, bounds: Box3, partial: boolean): boolean {
    const reachable = this.canReachView(bounds);
    if (!reachable) this.omitted.push(bounds);
    object.castShadow = reachable && (!partial || this.intersectsChanges(bounds));
    return reachable;
  }

  private intersectsChanges(bounds: Box3): boolean {
    const shadow = this.extent.copy(bounds).applyMatrix4(this.key.shadow.matrix);
    return this.regions.some((region) => region.intersectsBox(shadow));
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
