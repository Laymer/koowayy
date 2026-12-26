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

// Points around the centre of the view, in view heights and with the nearest first. The centre of a
// bolt is inside its flange, and its visible head can be on any side.
const offsets = [0, -0.12, 0.12, -0.24, 0.24, -0.36, 0.36];
const probes = offsets
  .flatMap((dx) => offsets.map((dy) => ({ dx, dy })))
  .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));

interface Offset {
  readonly dx: number;
  readonly dy: number;
}

/** Page position of a point that is given relative to the centre of the view. */
async function fromCentre(page: Page, { dx, dy }: Offset): Promise<{ x: number; y: number }> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  return {
    x: box.x + box.width / 2 + dx * box.height,
    y: box.y + box.height / 2 + dy * box.height,
  };
}

/**
 * Moves the pointer around the centre of the view until it finds the part. This also waits for the
 * camera, which moves to a linked part when its chunk has arrived.
 */
async function hoverNearCentre(page: Page, code: string): Promise<Offset> {
  await expect(settled(page)).toBeVisible();
  let found: Offset | undefined;
  await expect(async () => {
    for (const probe of probes) {
      const { x, y } = await fromCentre(page, probe);
      await page.mouse.move(x, y);
      // The first frame finds the part, and the tooltip follows before the second.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      // Reads without waiting, because the tooltip can disappear at any time.
      const shown = await tooltip(page).locator('strong').allTextContents();
      if (shown.includes(code)) {
        found = probe;
        return;
      }
    }
    throw new Error(`${code} is not visible near the centre`);
  }).toPass({ timeout: 20_000 });
  if (!found) throw new Error('Unreachable');
  return found;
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
  const all = await allParts();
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
