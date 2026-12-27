import { Box3, MathUtils, PerspectiveCamera, Sphere, Vector3 } from 'three';

const MARGIN = 1.1;
const NEAR_FRACTION = 0.05;
const MIN_NEAR = 0.001;

/** Distance at which a sphere fits in both the vertical and horizontal field of view. */
export function fitDistance(radius: number, verticalFovDegrees: number, aspect: number): number {
  const halfVertical = MathUtils.degToRad(verticalFovDegrees) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  return (radius * MARGIN) / Math.sin(Math.min(halfVertical, halfHorizontal));
}

/** Distance at which all corners of a box fit. Closer than for a sphere if the box is elongated. */
export function fitBoxDistance(
  bounds: Box3,
  direction: Vector3,
  verticalFovDegrees: number,
  aspect: number,
  covered = 0,
): number {
  const vertical = Math.tan(MathUtils.degToRad(verticalFovDegrees) / 2);
  const right = new Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  const center = bounds.getCenter(new Vector3());
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const corner = new Vector3(x, y, z).sub(center);
        const half = Math.max(
          Math.abs(corner.dot(right)) / (vertical * aspect),
          Math.abs(corner.dot(up)) / (vertical * (1 - covered)),
        );
        distance = Math.max(distance, half * MARGIN + corner.dot(direction));
      }
  return distance;
}

export function boundingSphere(bounds: Box3): Sphere {
  const sphere = bounds.getBoundingSphere(new Sphere());
  sphere.radius = Math.max(sphere.radius, 0.001);
  return sphere;
}

/**
 * Fits the clipping planes to the scene. Depth precision then stays useful both for the whole
 * facility and for a single washer.
 */
export function updateClipping(camera: PerspectiveCamera, target: Vector3, scene: Sphere): void {
  // Clipping planes are perpendicular to the view, so measure depth along it. The distance to the
  // center would be too large once the view is panned.
  const forward = target.clone().sub(camera.position).normalize();
  const toCenter = scene.center.clone().sub(camera.position).dot(forward);
  const near = Math.max(
    toCenter - scene.radius,
    camera.position.distanceTo(target) * NEAR_FRACTION,
    MIN_NEAR,
  );
  const far = Math.max((toCenter + scene.radius) * 1.01, near * 2);
  if (near !== camera.near || far !== camera.far) {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
}
