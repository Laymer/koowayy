import { expect, test } from '@playwright/test';
import { signIn } from '../support/login';
import { credentials, MockApi } from '../support/mock-api';

test('signs in, survives a reload and signs out', async ({ page }) => {
  await MockApi.install(page);
  await page.goto('/catalogue');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fcatalogue$/);

  await signIn(page, credentials.username, credentials.password);
  await expect(page).toHaveURL(/\/catalogue$/);
  await expect(page.getByRole('banner')).toContainText('viewer');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.goto('/catalogue');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fcatalogue$/);
});

for (const path of ['/plants', '/plants/1?part=2', '/catalogue?q=bolt', '/']) {
  test(`${path} asks anonymous visitors to sign in and requests no data`, async ({ page }) => {
    const api = await MockApi.install(page);
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    expect(api.requests.filter((request) => !request.includes(' /auth/'))).toEqual([]);
  });
}

test('rejects wrong credentials without saying which part was wrong', async ({ page }) => {
  await MockApi.install(page);
  await page.goto('/login');
  await signIn(page, 'nobody', 'wrong');

  await expect(page.locator('form').getByRole('alert')).toHaveText(
    'The username or password is incorrect.',
  );
  await expect(page.getByLabel('Password')).toHaveValue('');
  await expect(page.getByLabel('Password')).toBeFocused();
});

test('moves focus to the first empty field', async ({ page }) => {
  const api = await MockApi.install(page);
  await page.goto('/login');
  await page.getByLabel('Username').fill('viewer');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Enter your password.')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeFocused();
  expect(api.requests).not.toContain('POST /auth/login');
});

test('sends one login request while the first is pending', async ({ page }) => {
  const api = await MockApi.install(page);
  let respond = () => {};
  const released = new Promise<void>((resolve) => (respond = resolve));
  api.on('POST /auth/login', async (route) => {
    await released;
    await MockApi.problem(route, 429, 'LOGIN_THROTTLED');
  });
  await page.goto('/login');
  await signIn(page, credentials.username, credentials.password);
  const pending = page.getByRole('button', { name: 'Signing in…' });
  await expect(pending).toHaveAttribute('aria-disabled', 'true');
  await pending.click({ force: true });
  respond();

  await expect(page.locator('form').getByRole('alert')).toContainText('Too many attempts');
  expect(api.requests.filter((request) => request === 'POST /auth/login')).toHaveLength(1);
});

test('does not leave the application after signing in', async ({ page, baseURL }) => {
  await MockApi.install(page);
  await page.goto('/login?returnUrl=//evil.example/phish');
  await signIn(page, credentials.username, credentials.password);
  await expect(page).toHaveURL(new URL('/plants', baseURL).href);
});

test('keeps credentials and the user out of browser storage', async ({ page }) => {
  await MockApi.install(page);
  await page.goto('/login');
  await signIn(page, credentials.username, credentials.password);
  await expect(page).toHaveURL(/\/plants$/);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});
