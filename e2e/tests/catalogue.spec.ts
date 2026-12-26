import { expect, test } from '@playwright/test';
import { MockApi } from '../support/mock-api';
import { BOLT_M16, FASTENER } from '../support/mock-catalogue';

let api: MockApi;

test.beforeEach(async ({ page }) => {
  api = await MockApi.install(page, { signedIn: true });
});

test('lists facilities and opens one', async ({ page }) => {
  await page.goto('/plants');
  const card = page.getByRole('listitem').filter({ hasText: 'KDH-001' });
  await expect(card.getByRole('heading')).toHaveText('Kőris District Heating Station');
  await expect(card.getByRole('term')).toHaveText(['Assemblies', 'Parts']);
  await card.getByRole('link', { name: 'Open facility Kőris District Heating Station' }).click();
  await expect(page).toHaveURL(new RegExp(`/plants/${api.catalogue.plant.id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Kőris District Heating Station',
  );
});

test('finds the M16 bolt and lists its eight occurrences', async ({ page }) => {
  await page.goto('/catalogue');
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  await page.getByLabel('Search').fill('m16');
  await expect(page.getByText('1–1 of 1 components')).toBeVisible();
  await expect(page).toHaveURL(/\?q=m16$/);

  await page.getByRole('link', { name: 'Hex bolt M16' }).click();
  const details = page.getByRole('complementary', { name: 'Component details' });
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('Hex bolt M16');
  await expect(details).toContainText('Fasteners');
  await expect(details.getByText('Thread pitch')).toBeVisible();
  await expect(details.getByText('2 mm')).toBeVisible();

  const occurrences = details.getByRole('listitem');
  await expect(occurrences).toHaveCount(8);
  await expect(occurrences.nth(0)).toContainText('0.2% / year');
  await expect(occurrences.nth(0)).toContainText('Catalogue default');
  await expect(occurrences.nth(1)).toContainText('0.35% / year');
  await expect(occurrences.nth(1)).toContainText('Part override');
  // Zero is a real override, not a missing value.
  await expect(occurrences.nth(2)).toContainText('0% / year');
  await expect(occurrences.nth(2)).toContainText('Part override');
});

test('keeps the search, page and selection across reload and back', async ({ page }) => {
  await page.goto('/catalogue');
  await page.getByLabel('Category').selectOption({ label: 'Fasteners' });
  await expect(page.getByText('1–25 of 30 components')).toBeVisible();
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.getByText('26–30 of 30 components')).toBeVisible();
  await page.getByRole('link', { name: 'Hex bolt M35' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Hex bolt M35');

  await page.reload();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Hex bolt M35');
  await expect(page.getByLabel('Category')).toHaveValue(FASTENER);
  await expect(page.getByText('Page 2 of 2')).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText('1–25 of 30 components')).toBeVisible();
});

test('returns to the first page when a filter changes', async ({ page }) => {
  await page.goto('/catalogue?page=2');
  await expect(page.getByText('26–31 of 31 components')).toBeVisible();
  await page.getByLabel('Sort by').selectOption({ label: 'Engineering code' });
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  await expect(page).toHaveURL(/\?sort=code$/);
});

test('does not search for every key press', async ({ page }) => {
  await page.goto('/catalogue');
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  api.requests.length = 0;
  await page.getByLabel('Search').pressSequentially('hex bolt m2', { delay: 20 });
  await expect(page.getByText('1–10 of 10 components')).toBeVisible();
  expect(api.requests).toEqual(['GET /catalogue/definitions']);
});

test('explains an empty result and clears the filters', async ({ page }) => {
  await page.goto('/catalogue?q=unobtainium');
  await expect(page.getByText('No components found.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
  await expect(page.getByLabel('Search')).toHaveValue('');
});

test('recovers from a page past the end and an unknown component', async ({ page }) => {
  await page.goto('/catalogue?page=9&definition=missing');
  await expect(page.getByText('This page is past the last result.')).toBeVisible();
  await expect(page.getByRole('complementary')).toContainText('This item does not exist.');
  await page.getByRole('link', { name: 'Close details' }).click();
  await page.getByRole('link', { name: 'Go to the first page' }).click();
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
});

test('offers a retry after a network failure', async ({ page }) => {
  let online = false;
  api.on('GET /catalogue/definitions', (route, url) =>
    online ? route.fulfill({ json: api.catalogue.respond(url) }) : route.abort(),
  );
  await page.goto('/catalogue');
  await expect(page.getByRole('main')).toContainText('koowayy cannot be reached right now.');
  online = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('1–25 of 31 components')).toBeVisible();
});

test('returns to the login page when the session expires', async ({ page }) => {
  await page.goto('/catalogue?q=m16');
  await expect(page.getByText('1–1 of 1 components')).toBeVisible();
  api.signedIn = false;
  await page.getByRole('link', { name: 'Hex bolt M16' }).click();
  await expect(page.getByText('Your session has expired.')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(`definition=${BOLT_M16}`)));
});

test('shows one panel at a time on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/catalogue?q=m16');
  await page.getByRole('link', { name: 'Hex bolt M16' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(page.getByRole('table')).toBeHidden();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'Close details' }).click();
  await expect(page.getByRole('table')).toBeVisible();
});
