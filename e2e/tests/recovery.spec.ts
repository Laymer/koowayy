import { expect, test } from '@playwright/test';
import { MockApi } from '../support/mock-api';
import { canvas, watchRelease } from '../support/scene';

test('a brief scene outage preserves the selected facility and session', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { plant, chunk } = api.catalogue;
  const path = '/plants/' + plant.id;
  const endpoint = `GET ${path}/scene/chunks/${chunk.chunk.id}`;
  let attempts = 0;
  api.on(endpoint, (route) => {
    attempts++;
    if (attempts === 1) return route.abort('connectionreset');
    if (attempts === 2) return MockApi.problem(route, 503, 'SERVICE_UNAVAILABLE');
    return route.fulfill({ json: chunk });
  });
  await page.goto(path);
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
  expect(attempts).toBe(3);
  await expect(page).toHaveURL(path);
  await expect(canvas(page)).toHaveCount(1);
  expect(api.requests).not.toContain('POST /auth/login');
});

test('signing out during backoff discards the viewer and outstanding reads', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const path = '/plants/' + api.catalogue.plant.id;
  const endpoint = 'GET ' + path + '/scene';
  api.on(endpoint, (route) => route.fulfill({ status: 503, headers: { 'Retry-After': '5' } }));
  let writes = 0;
  api.on('POST /auth/logout', (route) =>
    ++writes === 1 ? route.abort('connectionreset') : route.fulfill({ status: 204 }),
  );
  await page.clock.install();
  await page.goto(path);
  await expect(canvas(page)).toBeVisible();
  await expect.poll(() => api.requests).toContain(endpoint);
  const released = await watchRelease(page);
  await page.route('**/*.js*', (route) => route.abort());
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(released).toBe(true);
  await page.clock.fastForward(60_000);
  await expect(canvas(page)).toHaveCount(0);
  expect(api.requests.filter((name) => name === endpoint)).toHaveLength(1);
  const retry = page.getByRole('button', { name: 'Retry sign-out' });
  await expect(retry).toBeVisible();
  await page.unroute('**/*.js*');
  api.requests.length = 0;
  await page.reload();
  await expect(retry).toBeVisible();
  // The document preloads /auth/me regardless of route, but no protected scene may reopen.
  expect(api.requests.filter((name) => name !== 'GET /auth/me')).toEqual([]);
  expect(writes).toBe(1);
  await retry.click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(writes).toBe(2);
});

test('expiry during reconnect stops retries and preserves the catalogue link', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const endpoint = 'GET /catalogue/definitions';
  const address = '/catalogue?q=m16';
  let attempts = 0;
  api.on(endpoint, (route) =>
    ++attempts === 1
      ? MockApi.problem(route, 502, 'SERVICE_UNAVAILABLE')
      : MockApi.problem(route, 401, 'AUTHENTICATION_REQUIRED'),
  );
  await page.goto(address);
  await expect(page).toHaveURL('/login?reason=expired&returnUrl=' + encodeURIComponent(address));
  await expect(page.getByText('Your session has expired.')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(attempts).toBe(2);
});
