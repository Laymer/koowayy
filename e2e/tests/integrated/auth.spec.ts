import { expect, test } from '@playwright/test';
import { signIn } from '../../support/login';

/** Uses the real backend. Set E2E_BASE_URL and a provisioned account to run it. */
const username = process.env['E2E_USERNAME'] ?? 'viewer';
const password = process.env['E2E_PASSWORD'] ?? '';

test.skip(password === '', 'E2E_PASSWORD is not set');

test('session survives a reload and ends on the server after sign-out', async ({
  page,
  context,
}) => {
  await page.goto('/catalogue');
  await signIn(page, username, password);
  await expect(page).toHaveURL(/\/catalogue$/);

  const cookies = await context.cookies();
  const session = cookies.find(({ httpOnly }) => httpOnly);
  expect(session, 'an HttpOnly session cookie').toBeDefined();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

  // The old cookie must be worthless, not only forgotten by the browser.
  if (session) await context.addCookies([session]);
  expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
  await page.goto('/catalogue');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fcatalogue$/);
});

test('wrong credentials show the same message for known and unknown users', async ({
  browserName,
  page,
}) => {
  // Every failure counts towards the server's limit, so do this in one browser only.
  test.skip(browserName !== 'chromium', 'Checks the server, not the browser');
  await page.goto('/login');
  for (const name of [username, 'no-such-user']) {
    await signIn(page, name, 'definitely-wrong');
    await expect(page.locator('form').getByRole('alert')).toHaveText(
      'The username or password is incorrect.',
    );
    await page.reload();
  }
});

test('anonymous API requests are rejected', async ({ request }) => {
  for (const path of [
    'auth/me',
    'plants',
    'catalogue/definitions',
    'models/fc40d91c-9c31-45c5-9296-c134ab94b903',
  ]) {
    expect((await request.get(`/api/v1/${path}`)).status(), path).toBe(401);
  }
});
