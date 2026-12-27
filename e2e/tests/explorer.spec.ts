import { expect, test, type Page } from '@playwright/test';
import {
  BOLT_IDS,
  BOLT_PERCENTAGES,
  boltOffset,
  JOINT_POSITION,
} from '../../frontend/src/app/rendering/testing/joint-scene';
import { MockApi } from '../support/mock-api';
import { BOLT_M16 } from '../support/mock-catalogue';
import { canvas, locate, watchRelease } from '../support/scene';

const tooltip = (page: Page) => page.getByRole('tooltip');
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Selected part' });

/** Page position of the top of a bolt head in the initial view. */
const boltHead = (page: Page, api: MockApi, index: number) => {
  const { x, z } = boltOffset(index);
  const [jx, jy, jz] = JOINT_POSITION;
  return locate(page, api.catalogue.manifest, [jx + x, jy + 0.035, jz + z]);
};

async function openJoint(page: Page, query = ''): Promise<MockApi> {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}${query}`);
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
  return api;
}

test('hovering identifies each of the eight bolts without any request', async ({ page }) => {
  const api = await openJoint(page);
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  for (const [i] of BOLT_IDS.entries()) {
    const { x, y } = await boltHead(page, api, i);
    await page.mouse.move(x, y);
    await expect(tooltip(page)).toContainText(`J-101-B0${i + 1}`);
    await expect(tooltip(page)).toContainText(`${BOLT_PERCENTAGES[i]}% / year`);
  }
  expect(requests).toEqual([]);

  await page.mouse.move(5, 5);
  await expect(tooltip(page)).toBeHidden();
});

test('pins a part, keeps it after a reload and clears it with Escape', async ({ page }) => {
  const api = await openJoint(page);
  const { x, y } = await boltHead(page, api, 1);
  await page.mouse.click(x, y);
  await expect(inspector(page)).toContainText('J-101-B02');
  await expect(inspector(page)).toContainText('0.35% / year');
  await expect(inspector(page)).toContainText('Part override');
  await expect(inspector(page)).toContainText('Thread pitch');
  await expect(page).toHaveURL(new RegExp(`part=${BOLT_IDS[1]}`));

  await page.reload();
  await expect(inspector(page)).toContainText('J-101-B02');
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toBeHidden();
  await expect(page).not.toHaveURL(/part=/);
});

test('dragging moves the camera and does not pin a part', async ({ page }) => {
  const api = await openJoint(page);
  const { x, y } = await boltHead(page, api, 6);
  const before = await canvas(page).screenshot();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 150, y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(inspector(page)).toBeHidden();
  await page.mouse.move(5, 5);
  expect((await canvas(page).screenshot()).equals(before)).toBe(false);
});

test('opens an occurrence from the catalogue in 3D and centres it', async ({ page }) => {
  await MockApi.install(page, { signedIn: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/catalogue?definition=${BOLT_M16}`);
  await page.getByRole('link', { name: 'Show J-101-B05 in 3D' }).click();
  await expect(inspector(page)).toContainText('J-101-B05');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  // The flanges hide the middle of the bolt, so look for its head just above the centre.
  await expect(async () => {
    const found: (string | null)[] = [];
    for (let up = 0; up <= 0.3; up += 0.03) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * (0.5 - up));
      await page.evaluate(() => new Promise(requestAnimationFrame));
      if (await tooltip(page).isVisible()) found.push(await tooltip(page).textContent());
    }
    expect(found.join()).toContain('J-101-B05');
  }).toPass({ timeout: 10_000 });
});

test('Home returns to the overview after focusing a part', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const api = await openJoint(page, `?part=${BOLT_IDS[4]}`);
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toBeHidden();
  await page.keyboard.press('Home');
  const { x, y } = await boltHead(page, api, 2);
  await page.mouse.move(x, y);
  await expect(tooltip(page)).toContainText('J-101-B03');
});

test('diagnostics show how the view performs and can be closed', async ({ page }) => {
  await openJoint(page);
  const toggle = page.getByRole('button', { name: 'Diagnostics' });
  const row = (label: string) => page.locator('dl > div').filter({ hasText: label });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(row('Parts in memory')).toContainText('35');
  await expect(row('Graphics memory')).toContainText(/≈ [1-9]\d* MiB/);
  await expect(row('Draw calls')).toContainText(/[1-9]/);
  await toggle.click();
  await expect(row('Draw calls')).toBeHidden();
});

test('explains a link to a part that does not exist', async ({ page }) => {
  await openJoint(page, '?part=00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('This part is not in the facility.')).toBeVisible();
});

test('recovers from a failed scene request', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { id } = api.catalogue.plant;
  let fail = true;
  api.on(`GET /plants/${id}/scene`, (route) =>
    fail
      ? MockApi.problem(route, 503, 'SERVICE_UNAVAILABLE')
      : route.fulfill({ json: api.catalogue.manifest }),
  );
  await page.goto(`/plants/${id}`);
  await expect(page.getByText('Loading failed')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: /again|retry/i }).click();
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
});

test('loads the scene again when its revision changed', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { id } = api.catalogue.plant;
  const chunk = `GET /plants/${id}/scene/chunks/${api.catalogue.chunk.chunk.id}`;
  let stale = true;
  api.on(chunk, (route) => {
    if (!stale) return route.fulfill({ json: api.catalogue.chunk });
    stale = false;
    return MockApi.problem(route, 409, 'SCENE_REVISION_CHANGED');
  });
  await page.goto(`/plants/${id}`);
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
  expect(api.requests.filter((request) => request === `GET /plants/${id}/scene`)).toHaveLength(2);
});

test('reuses the validated 3D view and releases it on sign out', async ({ page }) => {
  const api = await openJoint(page);
  const isReleased = await watchRelease(page);
  const facilities = page.getByRole('link', { name: 'Facilities' });
  await facilities.click();
  await expect(canvas(page)).toHaveCount(0);

  api.requests.length = 0;
  await page.getByRole('link', { name: /^Open / }).click();
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(api.requests).toContain('GET /auth/me');
  expect(api.requests).toContain(`GET /plants/${api.catalogue.plant.id}`);
  expect(api.requests.filter((request) => request.includes('/scene'))).toEqual([]);
  expect(await isReleased()).toBe(false);

  await facilities.click();
  await expect(canvas(page)).toHaveCount(0);
  expect(await isReleased()).toBe(false);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(api.signedIn).toBe(false);
  await expect.poll(isReleased).toBe(true);
});
