import { expect, test, type Page } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import { openDeployment, useDeployment } from '../../support/facility';
import { canvas, locate } from '../../support/scene';

useDeployment();

const tooltip = (page: Page) => page.getByRole('tooltip');
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Selected part' });
const settled = (page: Page) => page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Moves the pointer around the centre of the view until it finds the part. */
async function hoverNearCentre(page: Page, code: string): Promise<{ x: number; y: number }> {
  await expect(settled(page)).toBeVisible();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  const offsets = [0, -0.05, 0.05, -0.1, 0.1, -0.16, 0.16, -0.22, 0.22, -0.3, 0.3];
  for (const dy of offsets) {
    for (const dx of offsets) {
      const x = box.x + box.width / 2 + dx * box.height;
      const y = box.y + box.height / 2 + dy * box.height;
      await page.mouse.move(x, y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const shown = tooltip(page).locator('strong');
      if ((await shown.count()) > 0 && (await shown.textContent()) === code) return { x, y };
    }
  }
  throw new Error(`${code} is not visible near the centre`);
}

test('the overview loads only a part of the station and identifies equipment', async ({ page }) => {
  const { path, manifest, parts, get } = await openDeployment(page, 'station');
  const chunks: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/scene/chunks/')) chunks.push(request.url());
  });
  await page.goto(path);
  await expect(settled(page)).toBeVisible();
  const shown = Number((await settled(page).textContent())?.split(' ')[0]?.replace(',', ''));
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(parts / 2);
  expect(new Set(chunks).size).toBe(chunks.length);

  // The pump trains are still boxes, which identify the whole assembly.
  const system = manifest.rootAssemblies.find(({ code }) => code === 'SYS-300');
  const children = await get<Schemas['Assembly'][]>(`/assemblies?parentId=${system?.id}`);
  const train = children.find(({ code }) => code === 'P-302');
  if (!train) throw new Error('The station has no pump P-302');
  const { min, max } = train.bounds;
  const top = await locate(page, manifest, [
    (min.x + max.x) / 2,
    max.y,
    min.z + (max.z - min.z) * 0.6,
  ]);
  await page.mouse.move(top.x, top.y);
  await expect(tooltip(page)).toContainText('P-302');
  await expect(tooltip(page)).toContainText(`${train.descendantPartCount} parts`);
});

test('a valve and two neighbouring bolts are different parts', async ({ page }) => {
  const { path, allParts } = await openDeployment(page, 'station');
  const all = await allParts();
  const valve = all.find(({ definition }) => definition.code === 'V-DN100');
  if (!valve) throw new Error('The station has no valve');
  await page.goto(`${path}?part=${valve.id}`);
  await expect(inspector(page)).toContainText(valve.definition.name);
  await hoverNearCentre(page, valve.instanceCode);
  await expect(tooltip(page)).toContainText(`${valve.failureProbability.percent}% / year`);

  // A bolt with its own probability, next to an identical one with a different value.
  const pair = all.flatMap((bolt) => {
    if (bolt.definition.code !== 'PW-HB-M16') return [];
    if (bolt.failureProbability.source !== 'INSTANCE_OVERRIDE') return [];
    const neighbour = all.find(
      ({ id, parentAssemblyId, definitionId, failureProbability }) =>
        id !== bolt.id &&
        parentAssemblyId === bolt.parentAssemblyId &&
        definitionId === bolt.definitionId &&
        failureProbability.percent !== bolt.failureProbability.percent,
    );
    return neighbour ? [[bolt, neighbour]] : [];
  })[0];
  if (!pair) throw new Error('No bolt has its own probability');
  for (const bolt of pair) {
    await page.goto(`${path}?part=${bolt.id}`);
    await expect(inspector(page)).toContainText(bolt.instanceCode);
    await page.keyboard.press('Escape');
    const { x, y } = await hoverNearCentre(page, bolt.instanceCode);
    await expect(tooltip(page)).toContainText(`${bolt.failureProbability.percent}% / year`);
    await page.mouse.click(x, y);
    await expect(page).toHaveURL(new RegExp(`part=${bolt.id}`));
  }
});

test('the imported impeller is drawn, identified and downloaded once', async ({ page }) => {
  const { path, allParts } = await openDeployment(page, 'station');
  const models: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/models/')) models.push(request.url());
  });
  const spare = (await allParts()).find(
    ({ definition, instanceCode }) =>
      definition.geometry.type === 'MODEL_FILE' && !instanceCode.includes('PUMP'),
  );
  if (!spare) throw new Error('The station has no spare impeller');
  await page.goto(`${path}?part=${spare.id}`);
  await expect(inspector(page)).toContainText(spare.definition.name);
  await hoverNearCentre(page, spare.instanceCode);
  expect(models).toHaveLength(1);

  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await hoverNearCentre(page, spare.instanceCode);
  expect(requests).toEqual([]);
});
