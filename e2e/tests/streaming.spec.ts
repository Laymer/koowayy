import { expect, test, type Page } from '@playwright/test';
import {
  stationJointPosition,
  StationScene,
} from '../../frontend/src/app/rendering/testing/station-scene';
import { requestedChunks } from '../support/facility';
import { MockApi } from '../support/mock-api';
import { canvas, locate } from '../support/scene';

const SIZE = { systems: 3, jointsPerSystem: 9 };

/** Serves a facility whose parts are only loaded when the camera is near. */
async function open(page: Page, delayMs = 0) {
  const api = await MockApi.install(page, { signedIn: true });
  const { id } = api.catalogue.plant;
  const station = new StationScene(id, SIZE);
  const chunks: string[] = [];
  const cancelled: string[] = [];
  const batches: string[][] = [];
  await page.route(`**/api/v1/plants/${id}/scene`, (route) =>
    route.fulfill({ json: station.manifest() }),
  );
  await page.route(`**/api/v1/plants/${id}/scene/chunks**`, async (route) => {
    const url = route.request().url();
    const ids = requestedChunks(url);
    const batch = new URL(url).pathname.endsWith('/scene/chunks');
    if (batch) batches.push(ids);
    chunks.push(...ids);
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    // A cancelled request can no longer be answered.
    const payload = ids.map((id) => station.chunk(id));
    await route.fulfill({ json: batch ? payload : payload[0] }).catch(() => undefined);
  });
  page.on('requestfailed', (request) => cancelled.push(request.url()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/plants/${id}`);
  const system = async (index: number) => {
    const { x, z } = stationJointPosition(SIZE, index, 4); // The joint in the middle.
    return locate(page, station.manifest(), [x, 1.03, z]);
  };
  return { chunks, cancelled, system, batches };
}

const status = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

test('loads parts only when the camera comes near', async ({ page }) => {
  const { chunks, system, batches } = await open(page);
  await expect(status(page, /^0 of 945 parts shown/)).toBeVisible();
  expect(chunks).toEqual([]);

  const middle = await system(1);
  /** Moves to the middle system first, and then to the joint in its middle. */
  const approach = async () => {
    await page.mouse.dblclick(middle.x, middle.y);
    const box = await canvas(page).boundingBox();
    if (!box) throw new Error('The canvas is not visible');
    await expect(async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole('tooltip')).toContainText('Assembly S1-4', { timeout: 500 });
    }).toPass();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  };
  await page.mouse.move(middle.x, middle.y);
  await expect(page.getByRole('tooltip')).toContainText('Assembly S1');
  await approach();
  await expect(status(page, /^(?!0 )\d+ of 945 parts shown/)).toBeVisible();
  const loaded = chunks.length;
  expect(loaded).toBeGreaterThan(1);
  expect(new Set(chunks).size).toBe(loaded);
  expect(batches.length).toBeGreaterThan(0);
  expect(batches.every((ids) => ids.length >= 2 && ids.length <= 4)).toBe(true);

  // The boxes return in the overview, and coming back needs no request.
  await page.keyboard.press('Escape');
  await canvas(page).press('Home');
  await expect(status(page, /^0 of 945 parts shown/)).toBeVisible();
  await approach();
  await expect(status(page, /^(?!0 )\d+ of 945 parts shown/)).toBeVisible();
  expect(chunks).toHaveLength(loaded);
});

test('leaving a system cancels its requests', async ({ page }) => {
  const { cancelled, chunks, system } = await open(page, 1500);
  await expect(status(page, /^0 of 945 parts shown/)).toBeVisible();
  const { x, y } = await system(0);
  await page.mouse.dblclick(x, y);
  await expect.poll(() => chunks.length).toBe(1);
  await page.keyboard.press('Home');
  await expect.poll(() => cancelled.length).toBe(1);
  await expect(status(page, /^0 of 945 parts shown/)).toBeVisible();
});
