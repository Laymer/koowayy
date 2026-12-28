import { Box3, Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';

/** A sphere around the camera would have an infinite size, which cannot be compared. */
const MAX_PIXELS = 100_000;

/** Judges how large objects appear to a camera, in CSS pixels. */
export class Visibility {
  private readonly frustum = new Frustum();
  private readonly position = new Vector3();
  private readonly world = new Matrix4();
  private readonly aspect: number;
  private readonly fov: number;
  private readonly viewProjection: Matrix4;
  private readonly pixelsPerRadian: number;
  private readonly sphere = new Sphere();
  private readonly point = new Vector3();

  constructor(
    camera: PerspectiveCamera,
    private readonly viewportHeight: number,
  ) {
    camera.updateMatrixWorld();
    this.world.copy(camera.matrixWorld);
    this.aspect = camera.aspect;
    this.fov = camera.fov;
    // The clipping planes of the camera follow the scene once per frame, so they may be outdated.
    const projection = new PerspectiveCamera(camera.fov, camera.aspect, 1e-3, 1e6).projectionMatrix;
    this.viewProjection = projection.clone().multiply(camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    this.position.setFromMatrixPosition(camera.matrixWorld);
    this.pixelsPerRadian = viewportHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
  }

  /** Near and far planes vary during rendering, but do not enter these visibility tests. */
  matches(camera: PerspectiveCamera, viewportHeight: number): boolean {
    camera.updateMatrixWorld();
    return (
      this.viewportHeight === viewportHeight &&
      this.aspect === camera.aspect &&
      this.fov === camera.fov &&
      this.world.equals(camera.matrixWorld)
    );
  }

  /** @param margin extra radius, relative to the size of the object */
  isInView(bounds: Box3, margin = 0): boolean {
    if (margin === 0) return this.frustum.intersectsBox(bounds);
    bounds.getBoundingSphere(this.sphere);
    this.sphere.radius *= 1 + margin;
    return this.frustum.intersectsSphere(this.sphere);
  }

  /** Diameter on the screen of the sphere around an object. */
  projectedDiameter(bounds: Box3): number {
    const { center, radius } = bounds.getBoundingSphere(this.sphere);
    const distance = center.distanceTo(this.position);
    if (distance <= radius) return MAX_PIXELS;
    return Math.min(((2 * radius) / distance) * this.pixelsPerRadian, MAX_PIXELS);
  }

  /** Largest size on the screen of a detail somewhere inside the bounds. */
  projectedDetail(sizeM: number, bounds: Box3): number {
    if (sizeM === 0) return 0;
    const distance = bounds.distanceToPoint(this.position);
    return Math.min((sizeM / Math.max(distance, 1e-3)) * this.pixelsPerRadian, MAX_PIXELS);
  }

  /** 0 in the middle of the view, 1 at its edges and beyond. */
  distanceFromCenter(bounds: Box3): number {
    const { x, y } = bounds.getCenter(this.point).applyMatrix4(this.viewProjection);
    return Math.min(Math.hypot(x, y), 1);
  }
}
