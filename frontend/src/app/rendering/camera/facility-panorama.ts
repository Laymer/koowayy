import { Box3, Camera, Frustum, MathUtils, Matrix4, Vector3 } from 'three';
import { toBox } from '../scene/bounds';
import type { FacilityManifest } from '../streaming/facility-layout';
import type { RecommendedView } from './camera-rig';

// Look along the grid from the station side. The smaller site is in the foreground.
const TOWARD_CAMERA = new Vector3(-0.74, 0.63, 1).normalize();
const RIGHT = new Vector3(0, 1, 0).cross(TOWARD_CAMERA).normalize();
const UP = TOWARD_CAMERA.clone().cross(RIGHT);

/** A panorama of two separate inventories in one world. */
export class FacilityPanorama {
  private readonly station: Box3;
  private readonly city: Box3;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();

  constructor(
    readonly sites: NonNullable<FacilityManifest['sites']>,
    private readonly network: readonly Box3[],
  ) {
    this.station = toBox(sites.station.bounds);
    this.city = toBox(sites.city.bounds);
  }

  /** Both sites use the same field of view, but their original close-ups face different ways. */
  focusDirection(bounds: Box3): Vector3 {
    const site = this.city.containsPoint(bounds.getCenter(new Vector3()))
      ? this.sites.city
      : this.sites.station;
    const { position, target } = site.camera;
    return new Vector3().subVectors(position, target);
  }

  /** Fit the shadow map locally whenever only one of the two sites can be seen. */
  localBounds(camera: Camera): Box3 | null {
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);
    const station = this.frustum.intersectsBox(this.station);
    const city = this.frustum.intersectsBox(this.city);
    if (station === city) return null;
    return station ? this.station : this.city;
  }

  /** Fit each site separately to avoid backing away for empty corners of the union. */
  readonly overview = (aspect: number, viewportHeight: number): RecommendedView => {
    const { verticalFovDegrees } = this.sites.station.camera;
    const tangent = Math.tan(MathUtils.degToRad(verticalFovDegrees) / 2);
    // Keep the bottom clear for meters and leave breathing room around the skyline.
    // On wide monitors the vertical fit dominates. Keep both sites centred as a pair.
    const width = tangent * Math.min(aspect, 1.65) * 0.92;
    // The toolbar wraps on phones, where the meters start folded. Shorter desktop
    // windows still need room for the open panel, including two rows on a tablet.
    const narrow = aspect * viewportHeight < 656;
    const top = tangent * (narrow ? 0.52 : 0.8);
    const reserved = narrow ? 125 : 240;
    const bottom = tangent * MathUtils.clamp(1 - (2 * reserved) / viewportHeight, 0.1, 0.5);
    let leftmost = -Infinity,
      rightmost = -Infinity,
      highest = -Infinity,
      lowest = -Infinity;
    for (const { min, max } of [this.station, this.city, ...this.network]) {
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const point = new Vector3(x, y, z);
            const depth = point.dot(TOWARD_CAMERA);
            const across = point.dot(RIGHT);
            const height = point.dot(UP);
            leftmost = Math.max(leftmost, depth * width - across);
            rightmost = Math.max(rightmost, depth * width + across);
            highest = Math.max(highest, depth * top + height);
            lowest = Math.max(lowest, depth * bottom - height);
          }
    }
    // Back up until the left/right planes and the top/bottom planes both enclose all corners.
    const distance = Math.max(
      (leftmost + rightmost) / (2 * width),
      (highest + lowest) / (top + bottom),
    );
    const position = TOWARD_CAMERA.clone()
      .multiplyScalar(distance)
      .addScaledVector(RIGHT, (rightmost - leftmost) / 2)
      .addScaledVector(UP, (highest - lowest + (bottom - top) * distance) / 2);
    // Orbit around the ground, regardless of how much of the lower view the meters cover.
    const target = position.clone().addScaledVector(TOWARD_CAMERA, -position.y / TOWARD_CAMERA.y);
    return { position, target, verticalFovDegrees };
  };
}
