import { expect, test, type Page } from '@playwright/test';
import { boltOffset, JOINT_POSITION } from '../../frontend/src/app/rendering/testing/joint-scene';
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

test('signing out offline removes the facility and leaves the retry to the user', async ({
  page,
}) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant, chunk } = api.catalogue;
  const chunkPath = `/plants/${plant.id}/scene/chunks/${chunk.chunk.id}`;
  api.on(`GET ${chunkPath}`, () => undefined); // Never answers.
  const cancelled: string[] = [];
  page.on('requestfailed', (request) => cancelled.push(new URL(request.url()).pathname));
  const logouts = () => api.requests.filter((name) => name === 'POST /auth/logout').length;
  await page.goto(`/plants/${plant.id}`);
  await expect.poll(() => api.requests).toContain(`GET ${chunkPath}`);
  const isReleased = await watchRelease(page);

  await page.route('**/*.js', (route) => route.abort('internetdisconnected'));
  // The server may have ended the session although its answer was lost.
  api.on('POST /auth/logout', (route) => route.abort('connectionreset'));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(canvas(page)).toHaveCount(0);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect.poll(isReleased).toBe(true);
  await expect.poll(() => cancelled).toContain(`/api/v1${chunkPath}`);
  const alert = page.getByRole('alert').filter({ hasText: 'Sign-out could not be confirmed' });
  await expect(alert).toBeVisible();
  await expect(page.getByLabel('Username')).toBeHidden();

  // Neither the recovered network nor a reload sends the request again or restores the session.
  await page.unroute('**/*.js');
  api.requests.length = 0;
  await page.goto(`/plants/${plant.id}`);
  const retry = page.getByRole('button', { name: 'Retry sign-out' });
  await expect(retry).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(api.requests.filter((name) => name !== 'GET /auth/me')).toEqual([]);

  await retry.click();
  await expect.poll(logouts).toBe(1);
  await expect(retry).toBeFocused();
  api.on('POST /auth/logout', (route) => {
    api.signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page.getByLabel('Username')).toBeFocused();
  expect(logouts()).toBe(2);

  api.on(`GET ${chunkPath}`, (route) => route.fulfill({ json: chunk }));
  await signIn(page, credentials.username, credentials.password);
  await expect(page).toHaveURL(`/plants/${plant.id}`);
  await expect(partsShown(page)).toBeVisible();
});

test('the view continues after the graphics device was lost', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}`);
  await expect(partsShown(page)).toBeVisible();
  const extension = await canvas(page).evaluateHandle((element) =>
    (element as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'),
  );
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
