import { expect, test } from '@playwright/test';
import { openDeployment, useDeployment } from '../../support/facility';

useDeployment();

test('finds the eight M16 bolts of the joint with their own probabilities', async ({ page }) => {
  await openDeployment(page, 'joint');
  await page.goto('/catalogue?q=M16');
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
