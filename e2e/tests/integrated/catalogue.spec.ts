import { expect, test } from '@playwright/test';
import { signIn } from '../../support/login';

const password = process.env['E2E_PASSWORD'];
const username = process.env['E2E_USERNAME'] ?? 'viewer';

test.skip(!password, 'E2E_PASSWORD is not set');

test('finds the eight M16 bolts of the joint with their own probabilities', async ({ page }) => {
  await page.goto('/catalogue?q=M16');
  await signIn(page, username, password ?? '');
  await page.getByRole('link', { name: 'Hex bolt M16' }).click();

  const occurrences = page.locator('kw-occurrence-list li');
  await expect(occurrences).toHaveCount(8);
  await expect(occurrences.filter({ hasText: 'J-101-B01' })).toContainText('0% / year');
  await expect(occurrences.filter({ hasText: 'J-101-B02' })).toContainText('0.35% / year');
  await expect(occurrences.filter({ hasText: 'J-101-B03' })).toContainText('0.2% / year');
  await expect(occurrences.filter({ hasText: 'Part override' })).toHaveCount(2);

  await page.reload();
  await expect(occurrences).toHaveCount(8);
});
