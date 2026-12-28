import { expect, test } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import {
  neighbouringBolts,
  openDeployment,
  requestedChunks,
  useDeployment,
} from '../../support/facility';
import {
  fromCentre,
  hoverNearCentre,
  inspector,
  locate,
  settled,
  tooltip,
} from '../../support/scene';

useDeployment();

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the overview loads only a part of the station and identifies equipment', async ({ page }) => {
  const { path, manifest, parts, get } = await openDeployment(page, 'station');
  const chunks: string[] = [];
  page.on('request', (request) => {
    chunks.push(...requestedChunks(request.url()));
  });
  await page.goto(path);
  await expect(settled(page)).toBeVisible();
  const shown = Number((await settled(page).textContent())?.split(' ')[0]?.replace(',', ''));
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(parts / 2);
  expect(chunks.length).toBeGreaterThan(0);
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

test('a valve is identified', async ({ page }) => {
  const { path, allParts } = await openDeployment(page, 'station');
  const all = await allParts();
  const valve = all.find(({ definition }) => definition.code === 'V-DN100');
  if (!valve) throw new Error('The station has no valve');
  await page.goto(`${path}?part=${valve.id}`);
  await expect(inspector(page)).toContainText(valve.definition.name);
  await hoverNearCentre(page, valve.instanceCode);
  await expect(tooltip(page)).toContainText(`${valve.failureProbability.percent}% / year`);
});

test('two neighbouring identical bolts are different parts', async ({ page }) => {
  const { path, allParts } = await openDeployment(page, 'station');
  const pair = neighbouringBolts(await allParts());
  for (const bolt of pair) {
    await page.goto(`${path}?part=${bolt.id}`);
    await expect(inspector(page)).toContainText(bolt.instanceCode);
    const offset = await hoverNearCentre(page, bolt.instanceCode);
    await page.keyboard.press('Escape');
    // The view becomes wider without the inspector, but the distance to its centre stays.
    await expect(inspector(page)).toBeHidden();
    const { x, y } = await fromCentre(page, offset);
    await page.mouse.move(x, y);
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
