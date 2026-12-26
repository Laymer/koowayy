import { expect, test, type Page } from '@playwright/test';
import { BOLT_IDS, JOINT_ID } from '../../frontend/src/app/rendering/testing/joint-scene';
import { MockApi } from '../support/mock-api';
import { HEATING, PUMP_TRAIN } from '../support/mock-catalogue';
import { canvas } from '../support/scene';

const tree = (page: Page) => page.getByRole('tree', { name: 'Assemblies' });
const item = (page: Page, name: string | RegExp) => tree(page).getByRole('treeitem', { name });
const breadcrumbs = (page: Page) => page.getByRole('navigation', { name: 'Selected assembly' });
const assemblyInspector = (page: Page) =>
  page.getByRole('complementary', { name: 'Selected assembly' });

async function open(page: Page, query = ''): Promise<MockApi> {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}${query}`);
  await expect(page.getByText('35 parts loaded', { exact: true })).toBeVisible();
  return api;
}

test('goes from a system down to a part and back up', async ({ page }) => {
  const api = await open(page);
  const children = () => api.requests.filter((request) => request.endsWith('/assemblies'));
  await expect(tree(page).getByRole('treeitem')).toHaveCount(2);
  expect(children()).toHaveLength(1);

  // Each level is requested when it is opened, and only once.
  const heating = item(page, 'Hot water system');
  await heating.locator('.toggle').click();
  await expect(item(page, 'Pump train P-101')).toBeVisible();
  await expect(assemblyInspector(page)).toBeHidden();
  await heating.locator('.toggle').click();
  await expect(item(page, 'Pump train P-101')).toBeHidden();
  await heating.locator('.toggle').click();
  await expect(item(page, 'Pump train P-101')).toBeVisible();
  expect(children()).toHaveLength(2);

  await item(page, 'Pump train P-101').click();
  await expect(assemblyInspector(page)).toContainText('P-101');
  await expect(assemblyInspector(page)).toContainText('Parts in total');
  await expect(page).toHaveURL(new RegExp(`assembly=${PUMP_TRAIN}`));

  await item(page, 'Pump train P-101').locator('.toggle').click();
  await tree(page).getByRole('treeitem', { level: 3 }).click();
  await assemblyInspector(page)
    .getByRole('button', { name: /J-101-B01/ })
    .click();
  await expect(page.getByRole('complementary', { name: 'Selected part' })).toContainText(
    'J-101-B01',
  );

  await breadcrumbs(page).getByRole('button', { name: 'Hot water system' }).click();
  await expect(assemblyInspector(page)).toContainText('HW');
  await expect(heating).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(assemblyInspector(page)).toBeHidden();
  await expect(breadcrumbs(page)).toBeHidden();
});

test('a link to a part opens the tree at its assembly', async ({ page }) => {
  await open(page, `?part=${BOLT_IDS[2]}`);
  await expect(breadcrumbs(page).getByRole('listitem')).toHaveCount(3);
  await expect(tree(page).getByRole('treeitem', { selected: true })).toHaveAttribute(
    'data-id',
    JOINT_ID,
  );
});

test('the tree works with the keyboard', async ({ page }) => {
  await open(page);
  await item(page, 'Hot water system').focus();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Pump train P-101')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Pump train P-101')).toBeFocused();
  await page.keyboard.press('End');
  await expect(item(page, 'Safety system')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(item(page, 'Hot water system')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`assembly=${HEATING}`));
  await page.keyboard.press('ArrowLeft');
  await expect(item(page, 'Pump train P-101')).toBeHidden();
});

test('pointing at an assembly outlines it in 3D', async ({ page }) => {
  await open(page);
  const before = await canvas(page).screenshot();
  await item(page, 'Hot water system').hover();
  await expect.poll(async () => (await canvas(page).screenshot()).equals(before)).toBe(false);
  await page.getByRole('heading', { level: 1 }).hover();
  await expect.poll(async () => (await canvas(page).screenshot()).equals(before)).toBe(true);
});

test('both panels can be collapsed', async ({ page }) => {
  await open(page, `?assembly=${PUMP_TRAIN}`);
  const width = async () => (await canvas(page).boundingBox())?.width ?? 0;
  await expect(assemblyInspector(page)).toBeVisible();
  const before = await width();
  await page.getByRole('button', { name: 'Assemblies', exact: true }).click();
  await expect(tree(page)).toBeHidden();
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(assemblyInspector(page)).toBeHidden();
  await expect.poll(width).toBeGreaterThan(before + 500);
});

test('a failed level can be loaded again', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const { id } = api.catalogue.plant;
  let fail = true;
  api.on(`GET /plants/${id}/assemblies`, (route) =>
    fail
      ? MockApi.problem(route, 503, 'SERVICE_UNAVAILABLE')
      : route.fulfill({
          json: api.catalogue.assemblies.filter(({ parentAssemblyId }) => !parentAssemblyId),
        }),
  );
  await page.goto(`/plants/${id}`);
  const panel = page.getByRole('complementary', { name: 'Assemblies' });
  await expect(panel.getByRole('alert')).toBeVisible();
  fail = false;
  await panel.getByRole('button', { name: /again|retry/i }).click();
  await expect(item(page, 'Hot water system')).toBeVisible();
});
