import { expect, test } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import { signIn } from '../../support/login';

const password = process.env['E2E_PASSWORD'];
const username = process.env['E2E_USERNAME'] ?? 'viewer';

test.skip(!password, 'E2E_PASSWORD is not set');

test('the tree opens every level down to an assembly with parts', async ({ page }) => {
  await page.goto('/plants');
  await signIn(page, username, password ?? '');
  await page.getByRole('link', { name: /^Open / }).click();
  await expect(page.getByRole('tree').getByRole('treeitem').first()).toBeVisible();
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
});
