import { expect, test } from '@playwright/test';
import { MockApi } from '../support/mock-api';

test.beforeEach(async ({ page }) => {
  await MockApi.install(page, { signedIn: true });
});

test('shell renders with navigation and no browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');

  await expect(page).toHaveURL(/\/plants$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Facilities' })).toBeVisible();

  await page.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page).toHaveURL(/\/catalogue$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Catalogue' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  expect(errors).toEqual([]);
});

test('refreshing a nested route keeps the route', async ({ page }) => {
  await page.goto('/catalogue');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
});

test('unknown routes show the not-found page', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
});

test('WebGL 2 is detected in a capable browser', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo')).toContainText('WebGL 2 available');
});

test('missing WebGL 2 is reported without blocking the application', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      return type === 'webgl2' ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await page.goto('/');

  await expect(page.getByRole('contentinfo')).toContainText('WebGL 2 unavailable');
  await expect(page.getByRole('note')).toContainText('3D explorer');
  await page.getByRole('link', { name: 'Catalogue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
});

test('keyboard users can skip to the main content', async ({ page }) => {
  await page.goto('/catalogue');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(/\/catalogue/);
});
