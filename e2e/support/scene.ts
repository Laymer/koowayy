import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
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

/** Capture only the rendered scene, independently of clocks, meters and controls. */
export async function captureScene(page: Page) {
  // Avoid waiting for a continually animating WebGL element to stabilize on each frame.
  await page.waitForLoadState('networkidle');
  const clip = await canvas(page).boundingBox();
  if (!clip) throw new Error('Missing 3D view');
  const style = readFileSync(new URL('../tests/visual/hide-overlays.css', import.meta.url), 'utf8');
  return () => page.screenshot({ clip, style });
}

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

export const tooltip = (page: Page) => page.getByRole('tooltip');
export const inspector = (page: Page) => page.getByRole('complementary', { name: 'Selected part' });
export const settled = (page: Page) => page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/);

// Points around the centre of the view, in view heights and with the nearest first. The centre of a
// bolt is inside its flange, and its visible head can be on any side.
const offsets = [0, -0.12, 0.12, -0.24, 0.24, -0.36, 0.36];
const probes = offsets
  .flatMap((dx) => offsets.map((dy) => ({ dx, dy })))
  .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));

interface Offset {
  readonly dx: number;
  readonly dy: number;
}

/** Page position of a point that is given relative to the centre of the view. */
export async function fromCentre(
  page: Page,
  { dx, dy }: Offset,
): Promise<{ x: number; y: number }> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  return {
    x: box.x + box.width / 2 + dx * box.height,
    y: box.y + box.height / 2 + dy * box.height,
  };
}

/**
 * Moves the pointer around the centre of the view until it finds the part. This also waits for the
 * camera, which moves to a linked part when its chunk has arrived.
 */
export async function hoverNearCentre(page: Page, code: string): Promise<Offset> {
  await expect(settled(page)).toBeVisible();
  let found: Offset | undefined;
  await expect(async () => {
    for (const probe of probes) {
      const { x, y } = await fromCentre(page, probe);
      await page.mouse.move(x, y);
      // The first frame finds the part, and the tooltip follows before the second.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      // Reads without waiting, because the tooltip can disappear at any time.
      const shown = await tooltip(page).locator('strong').allTextContents();
      if (shown.includes(code)) {
        found = probe;
        return;
      }
    }
    throw new Error(`${code} is not visible near the centre`);
  }).toPass({ timeout: 20_000 });
  if (!found) throw new Error('Unreachable');
  return found;
}
