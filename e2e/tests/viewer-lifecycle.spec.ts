import { expect, test, type Page } from '@playwright/test';
import { boltOffset, JOINT_POSITION } from '../../frontend/src/app/rendering/testing/joint-scene';
import { example } from '../support/examples';
import { signIn } from '../support/login';
import { credentials, MockApi } from '../support/mock-api';
import { canvas, locate, watchRelease } from '../support/scene';

const [jx, jy, jz] = JOINT_POSITION;
const tooltip = (page: Page) => page.getByRole('tooltip');
const partsShown = (page: Page) => page.getByText('35 parts shown', { exact: true });

async function hoverFirstBolt(page: Page, api: MockApi): Promise<void> {
  const { x, z } = boltOffset(0);
  const bolt = await locate(page, api.catalogue.manifest, [jx + x, jy + 0.035, jz + z]);
  await page.mouse.move(bolt.x, bolt.y);
}

test('opening a facility requests everything once', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant, chunk } = api.catalogue;
  await page.goto(`/plants/${plant.id}`);
  await expect(partsShown(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(new Set(api.requests).size).toBe(api.requests.length);
  expect(api.requests).toContain(`GET /plants/${plant.id}/scene/chunks/${chunk.chunk.id}`);
  expect(api.requests.length).toBeLessThanOrEqual(8);
});

test('an assembly is shown and identified while its parts are loading', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant, chunk } = api.catalogue;
  let deliver = () => {};
  const delivered = new Promise<void>((resolve) => (deliver = resolve));
  api.on(`GET /plants/${plant.id}/scene/chunks/${chunk.chunk.id}`, async (route) => {
    await delivered;
    await route.fulfill({ json: chunk });
  });
  await page.goto(`/plants/${plant.id}`);
  await expect(page.getByText('Loading, 0 of 35 parts shown…')).toBeVisible();
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('35 parts');

  deliver();
  await expect(partsShown(page)).toBeVisible();
  // The pointer has not moved, but the part has replaced the assembly.
  await expect(tooltip(page)).toContainText('J-101-B01');
});

test('an expired session removes the facility from the page', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { id } = api.catalogue.plant;
  await page.goto(`/plants/${id}`);
  await expect(partsShown(page)).toBeVisible();
  const isReleased = await watchRelease(page);

  api.signedIn = false;
  await page.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page).toHaveURL(/\/login\?reason=expired&returnUrl=/);
  await expect(canvas(page)).toHaveCount(0);
  await expect.poll(isReleased).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await expect(canvas(page)).toHaveCount(0);

  await signIn(page, credentials.username, credentials.password);
  await expect(page).not.toHaveURL(/\/login/);
});

test('opening a prepared scene checks that the account is still the same', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant, chunk } = api.catalogue;
  await page.goto('/plants');
  await expect
    .poll(() => api.requests)
    .toContain(`GET /plants/${plant.id}/scene/chunks/${chunk.chunk.id}`);
  await page.waitForLoadState('networkidle');
  api.requests.length = 0;
  // Model signing into a different account in a second tab while reading the facility list.
  api.on('GET /auth/me', (route) =>
    route.fulfill({
      json: { ...example('User'), id: 'a5f45d9c-9a8d-4cda-911d-abc1f453dfcb', username: 'other' },
    }),
  );
  await page.getByRole('link', { name: /^Open facility / }).click();
  await expect(page).toHaveURL(/\/login\?reason=expired/);
  await expect(canvas(page)).toHaveCount(0);
  expect(api.requests).toContain('GET /auth/me');
  expect(api.requests.filter((request) => request.includes('/scene'))).toEqual([]);
});

test('an uppercase facility link accepts a canonical UUID from the server', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant } = api.catalogue;
  const path = `/plants/${plant.id.toUpperCase()}`;
  api.on(`GET ${path}`, (route) => route.fulfill({ json: plant }));
  await page.goto(path);
  await expect(partsShown(page)).toBeVisible();
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('J-101-B01');
});

/** Leave a loaded joint on the catalogue page without triggering speculative card preparation. */
async function pauseJoint(page: Page) {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}`);
  await expect(partsShown(page)).toBeVisible();
  const released = await watchRelease(page);
  await page.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  expect(await released()).toBe(false);
  api.requests.length = 0;
  return { api, released };
}

for (const check of ['user', 'revision']) {
  test(`a paused view stays detached until the server confirms the ${check}`, async ({ page }) => {
    const { api, released } = await pauseJoint(page);
    const { plant } = api.catalogue;
    const endpoint = check === 'user' ? 'GET /auth/me' : `GET /plants/${plant.id}`;
    const answer = Promise.withResolvers<void>();
    api.on(endpoint, async (route) => {
      await answer.promise;
      await route.fulfill({ json: check === 'user' ? example('User') : plant });
    });
    try {
      await page.goBack();
      await expect(page.locator('kw-scene-viewport')).toBeAttached();
      await expect.poll(() => api.requests).toContain(endpoint);
      await expect(canvas(page)).toHaveCount(0);
      await expect(partsShown(page)).toHaveCount(0);
    } finally {
      answer.resolve();
    }
    await expect(partsShown(page)).toBeVisible();
    expect(await released()).toBe(false);
    expect(api.requests.filter((request) => request.includes('/scene'))).toEqual([]);
    await hoverFirstBolt(page, api);
    await expect(tooltip(page)).toContainText('J-101-B01');
  });
}

test('returning to a new scene revision replaces the paused context and bolt data', async ({
  page,
}) => {
  const { api, released } = await pauseJoint(page);
  const { plant, manifest, chunk } = api.catalogue;
  plant.sceneRevision = manifest.sceneRevision = chunk.sceneRevision = 2;
  const bolt = chunk.instances.find((part) => part.instanceCode === 'J-101-B01');
  if (!bolt) throw new Error('Missing first bolt');
  bolt.failureProbability = { percent: 0.75, period: 'YEAR', source: 'INSTANCE_OVERRIDE' };

  await page.goBack();
  await expect.poll(released).toBe(true);
  await expect(partsShown(page)).toBeVisible();
  expect(api.requests).toContain(`GET /plants/${plant.id}/scene/chunks/${chunk.chunk.id}`);
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('J-101-B01');
  await expect(tooltip(page)).toContainText('0.75% / year');
});

test('a session that expired while away discards the paused context', async ({ page }) => {
  const { api, released } = await pauseJoint(page);
  // Only the session check fails, so a separate page request cannot mask a missing check.
  api.on('GET /auth/me', (route) => MockApi.problem(route, 401, 'AUTHENTICATION_REQUIRED'));
  await page.goBack();
  await expect(page).toHaveURL(/\/login\?reason=expired/);
  await expect.poll(released).toBe(true);
  await expect(canvas(page)).toHaveCount(0);
  expect(api.requests.filter((request) => request.includes('/scene'))).toEqual([]);
});

test('a paused context expires after five minutes without reopening the view', async ({ page }) => {
  await page.clock.install();
  const { released } = await pauseJoint(page);
  await page.clock.fastForward(4 * 60_000);
  expect(await released()).toBe(false);
  await page.clock.fastForward(60_000);
  await expect.poll(released).toBe(true);
});

test('memory pressure releases a paused graphics context immediately', async ({ page }) => {
  const { released } = await pauseJoint(page);
  await page.evaluate(() => window.dispatchEvent(new Event('memorypressure')));
  await expect.poll(released).toBe(true);
});

function contextLoss(page: Page) {
  return canvas(page).evaluateHandle((element) =>
    (element as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'),
  );
}

test('leaving during graphics context loss forces a fresh viewer on return', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}`);
  await expect(partsShown(page)).toBeVisible();
  const extension = await contextLoss(page);
  await extension.evaluate((lose) => lose?.loseContext());
  await expect(page.getByText('The browser stopped the 3D view.')).toBeVisible();
  await page.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  api.requests.length = 0;
  await page.goBack();
  await expect(partsShown(page)).toBeVisible();
  expect(api.requests).toContain(`GET /plants/${api.catalogue.plant.id}/scene`);
  const released = await watchRelease(page);
  expect(await released()).toBe(false);
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('J-101-B01');
});

test('the view continues after the graphics device was lost', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}`);
  await expect(partsShown(page)).toBeVisible();
  const extension = await contextLoss(page);
  await page.mouse.move(5, 5);
  const before = await canvas(page).screenshot();

  await extension.evaluate((lose) => lose?.loseContext());
  const message = page.getByText('The browser stopped the 3D view.');
  await expect(message).toBeVisible();
  await extension.evaluate((lose) => lose?.restoreContext());
  await expect(message).toBeHidden();

  await expect.poll(async () => (await canvas(page).screenshot()).equals(before)).toBe(true);
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('J-101-B01');
});

test('a facility can be opened again and again', async ({ page }) => {
  test.slow();
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (/context/i.test(message.text())) warnings.push(message.text());
  });
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto('/plants');
  // Browsers allow 16 graphics contexts and warn when they have to drop one.
  for (let visit = 0; visit < 18; visit++) {
    await page.getByRole('link', { name: /^Open / }).click();
    await expect(partsShown(page)).toBeVisible();
    await page.getByRole('link', { name: 'Facilities' }).click();
    await expect(canvas(page)).toHaveCount(0);
  }
  await page.getByRole('link', { name: /^Open / }).click();
  await expect(partsShown(page)).toBeVisible();
  await hoverFirstBolt(page, api);
  await expect(tooltip(page)).toContainText('J-101-B01');
  expect(warnings).toEqual([]);
});
