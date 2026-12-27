import { expect, test, type Page } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import {
  neighbouringBolts,
  openDeployment,
  password,
  useDeployment,
  username,
} from '../../support/facility';
import { signIn } from '../../support/login';
import {
  canvas,
  hoverNearCentre,
  inspector,
  settled,
  tooltip,
  watchRelease,
} from '../../support/scene';

useDeployment();
test.use({ reducedMotion: 'reduce' });

type Deployment = Awaited<ReturnType<typeof openDeployment>>;

async function openCard(page: Page, { plant, path }: Deployment) {
  const card = page.getByRole('listitem').filter({ hasText: plant.code });
  await expect(card).toContainText(plant.description);
  await expect(card.locator('dd')).toHaveText(
    [plant.assemblyCount, plant.partCount].map((value) => value.toLocaleString('en')),
  );
  await card.getByRole('link', { name: `Open facility ${plant.name}`, exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(plant.name);
  await expect(canvas(page)).toBeVisible();
}

test('open Mátra and inspect the cutaway, turbine, towers and cooling water pump', async ({
  page,
}) => {
  const nuclear = await openDeployment(page, 'nuclear');
  await page.goto('/plants');
  await openCard(page, nuclear);
  await expect(settled(page)).toBeVisible();
  const shown = Number((await settled(page).innerText()).split(' ')[0]?.replaceAll(',', ''));
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(nuclear.parts);
  const tree = page.getByRole('tree');
  const panel = page.getByRole('complementary', { name: 'Selected assembly' });
  await expect(tree.getByRole('treeitem', { level: 1 })).toHaveCount(10);
  for (const path of [
    ['NPP-100', 'CTN-101'],
    ['NPP-400', 'TG-401'],
    ['NPP-600', 'CT-601'],
    ['NPP-700', 'CW-701', 'CW-701-P1'],
  ]) {
    let level: readonly Pick<Schemas['Assembly'], 'code' | 'id' | 'name'>[] =
      nuclear.manifest.rootAssemblies;
    for (const code of path) {
      const current = level.find((assembly) => assembly.code === code);
      if (!current) throw new Error(`Missing assembly ${code}`);
      const row = tree.locator(`[data-id="${current.id}"]`);
      if (code === path.at(-1)) {
        await row.click();
        await expect(panel.getByRole('heading', { level: 2 })).toHaveText(code);
        await expect(panel).toContainText(current.name);
        await expect(settled(page)).toBeVisible();
      } else {
        await row.locator('.toggle').click();
        level = await nuclear.get<Schemas['Assembly'][]>(`/assemblies?parentId=${current.id}`);
      }
    }
  }
  await page.getByRole('button', { name: 'Overview' }).click();
  await expect(settled(page)).toBeVisible();
});

test('hover adjacent cooling water bolts without fetching their properties', async ({ page }) => {
  const { path, allParts } = await openDeployment(page, 'nuclear');
  const pair = neighbouringBolts(await allParts(), 'CW-701-P1-DISCHARGE-CHECK-OUT-');
  for (const bolt of pair) {
    await page.goto(`${path}?part=${bolt.id}`);
    await expect(inspector(page)).toContainText(bolt.instanceCode);
    await expect(inspector(page)).toContainText(bolt.definition.name);
    await hoverNearCentre(page, bolt.instanceCode);
    await page.mouse.move(0, 0);
    await expect(tooltip(page)).toBeHidden();
    await page.waitForLoadState('networkidle');
    const requests: string[] = [];
    const record = (request: { url(): string }) => requests.push(request.url());
    page.on('request', record);
    await hoverNearCentre(page, bolt.instanceCode);
    await expect(tooltip(page)).toContainText(`${bolt.failureProbability.percent}% / year`);
    page.off('request', record);
    expect(requests).toEqual([]);
  }
});

test('follow the shared impeller from Mátra to Kőris and reload its address', async ({ page }) => {
  const nuclear = await openDeployment(page, 'nuclear');
  const station = await openDeployment(page, 'station');
  const spare = (await nuclear.allParts()).find(
    (part) => part.instanceCode === 'NMA-1001-IMPELLER',
  );
  if (!spare) throw new Error('Missing workshop impeller');
  expect(spare.definition.code).toBe('EQ-IMPELLER-200');
  await page.goto(`${nuclear.path}?part=${spare.id}`);
  await expect(inspector(page)).toContainText(spare.instanceCode);
  await expect(settled(page)).toBeVisible();
  const released = await watchRelease(page);
  await inspector(page).getByRole('link', { name: 'Show in catalogue' }).click();
  const occurrences = page.locator('kw-occurrence-list li');
  const here = occurrences.filter({ hasText: nuclear.plant.name });
  await expect(here.filter({ hasText: spare.instanceCode })).toHaveCount(1);
  // The workshop spare is the final Mátra impeller on page one. The five
  // Kőris impellers follow on page two in the shared catalogue.
  await page
    .getByRole('navigation', { name: 'Occurrence pages' })
    .getByRole('button', { name: 'Next' })
    .click();
  const there = occurrences.filter({ hasText: station.plant.name });
  const link = there.getByRole('link', { name: 'Show MA-701-IMPELLER in 3D' });
  const address = await link.getAttribute('href');
  if (!address) throw new Error('Missing Kőris occurrence address');
  expect(address).toMatch(new RegExp(`^${station.path}\\?part=[0-9a-f-]+$`));
  await link.click();
  await expect.poll(released).toBe(true);
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page).toHaveURL(address);
    await expect(inspector(page)).toContainText('MA-701-IMPELLER');
    await expect(inspector(page)).toContainText(spare.definition.name);
    await hoverNearCentre(page, 'MA-701-IMPELLER');
  }
});

test('switching facilities releases old viewers and ignores a late Mátra chunk', async ({
  page,
}) => {
  const nuclear = await openDeployment(page, 'nuclear');
  const station = await openDeployment(page, 'station');
  const delayed = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  await page.route(
    `**${nuclear.api}/scene/chunks/**`,
    async (route) => {
      const response = await route.fetch();
      delayed.resolve();
      await resume.promise;
      await route.fulfill({ response });
      finished.resolve();
    },
    { times: 1 },
  );
  const facilities = page.getByRole('link', { name: 'Facilities' });
  await page.goto('/plants');
  await expect(page.getByRole('link', { name: /^Open facility / })).toHaveCount(2);
  await openCard(page, nuclear);
  try {
    await delayed.promise;
    const released = await watchRelease(page);
    await facilities.click();
    await openCard(page, station);
    await expect.poll(released).toBe(true);
  } finally {
    resume.resolve();
  }
  await finished.promise;
  for (const target of [nuclear, station]) {
    await expect(settled(page)).toBeVisible();
    const released = await watchRelease(page);
    await facilities.click();
    await openCard(page, target);
    await expect.poll(released).toBe(true);
    await expect(settled(page)).toContainText(target.parts.toLocaleString('en'));
    await expect(page.getByRole('treeitem', { level: 1 })).toHaveCount(
      target.manifest.rootAssemblies.length,
    );
    await expect(inspector(page)).toBeHidden();
  }
});

test('recover the graphics context and release the Mátra scene on logout', async ({
  page,
  browser,
}) => {
  const nuclear = await openDeployment(page, 'nuclear');
  // Signing out of the setup session would invalidate the other tests' shared cookie.
  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await guest.goto(nuclear.path);
    await signIn(guest, username, password);
    await expect(settled(guest)).toBeVisible();
    const extension = await canvas(guest).evaluateHandle((element) =>
      (element as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'),
    );
    await extension.evaluate((lose) => lose?.loseContext());
    const warning = guest.getByText('The browser stopped the 3D view.');
    await expect(warning).toBeVisible();
    await extension.evaluate((lose) => lose?.restoreContext());
    await expect(warning).toBeHidden();
    await expect(settled(guest)).toContainText(nuclear.parts.toLocaleString('en'));
    const released = await watchRelease(guest);
    await guest.getByRole('button', { name: 'Sign out' }).click();
    await expect(guest).toHaveURL(/\/login$/);
    await expect(canvas(guest)).toHaveCount(0);
    await expect.poll(released).toBe(true);
    expect((await guest.request.get(`${nuclear.api}/scene`)).status()).toBe(401);
  } finally {
    await guest.close();
  }
});
