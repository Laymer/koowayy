import { expect, test, type Page } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import { useDeployment } from '../../support/facility';

useDeployment();

test('the tree opens every level down to an assembly with parts', async ({ page }) => {
  const plants = (await (await page.request.get('/api/v1/plants')).json()) as Schemas['Plant'][];
  expect(plants.length).toBeGreaterThan(0);
  for (const plant of plants) await openTree(page, plant);
});

async function openTree(page: Page, plant: Schemas['Plant']): Promise<void> {
  await page.goto('/plants');
  await page.getByRole('listitem').filter({ hasText: plant.code }).getByRole('link').click();
  if (plant.code === 'HBC-001') {
    await page
      .getByRole('group', { name: 'Assembly site' })
      .getByRole('button', { name: 'Harbor City' })
      .click();
  }
  await expect(page).toHaveURL(`/plants/${plant.id}`);
  await expect(page.getByRole('tree').getByRole('treeitem').first()).toBeVisible({
    timeout: 30_000,
  });
  const assemblies = `/api/v1${new URL(page.url()).pathname}/assemblies`;

  const path: Schemas['Assembly'][] = [];
  for (;;) {
    const parent = path.at(-1);
    const url = parent ? `${assemblies}?parentId=${parent.id}` : assemblies;
    const level = (await (await page.request.get(url)).json()) as Schemas['Assembly'][];
    const next = level.find(({ descendantPartCount }) => descendantPartCount > 0);
    if (!next) break;
    const row = page.locator(`[role=treeitem][data-id="${next.id}"]`);
    await expect(row).toContainText(next.name);
    path.push(next);
    if (next.directChildCount === 0) {
      await row.click();
      break;
    }
    await row.locator('.toggle').click();
  }

  const last = path.at(-1);
  if (!last) throw new Error('The facility has no assembly with parts');
  const steps = page.getByRole('navigation', { name: 'Selected assembly' }).getByRole('button');
  await expect(steps).toHaveText(path.map(({ name }) => name));
  const inspector = page.getByRole('complementary', { name: 'Selected assembly' });
  await expect(inspector).toContainText(last.code);

  // A link to the selection works in a new visit too.
  await page.reload();
  await expect(steps).toHaveText(path.map(({ name }) => name));
}
