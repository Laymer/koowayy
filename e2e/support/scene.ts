import type { Locator, Page } from '@playwright/test';
import type { Schemas } from './examples';

type Vector = readonly [number, number, number];

const subtract = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (a: Vector): Vector => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const toVector = ({ x, y, z }: { x: number; y: number; z: number }): Vector => [x, y, z];

export const canvas = (page: Page): Locator => page.locator('kw-scene-viewport canvas');

/** Tells whether the 3D view that is open now has been released, also after its page is closed. */
export async function watchRelease(page: Page): Promise<() => Promise<boolean>> {
  const context = await canvas(page).evaluateHandle((element) => {
    const gl = (element as HTMLCanvasElement).getContext('webgl2');
    if (!gl) throw new Error('The canvas has no graphics context');
    return gl;
  });
  return () => context.evaluate((gl) => gl.isContextLost());
}

/**
 * Page position of a world position in the manifest's recommended view. Calculated independently
 * of the application, so that tests also cover its camera setup. Landscape views only.
 */
export async function locate(
  page: Page,
  { camera }: Schemas['SceneManifest'],
  world: Vector,
): Promise<{ x: number; y: number }> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  const eye = toVector(camera.position);
  const forward = normalize(subtract(toVector(camera.target), eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const offset = subtract(world, eye);
  const scale =
    box.height / 2 / Math.tan((camera.verticalFovDegrees * Math.PI) / 360) / dot(offset, forward);
  return {
    x: box.x + box.width / 2 + dot(offset, right) * scale,
    y: box.y + box.height / 2 - dot(offset, up) * scale,
  };
}
