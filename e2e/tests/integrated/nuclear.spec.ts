import { expect, test } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import {
  openCard,
  openDeployment,
  password,
  useDeployment,
  username,
} from '../../support/facility';
import { signIn } from '../../support/login';
import {
  canvas,
  captureScene,
  hoverNearCentre,
  inspector,
  settled,
  tooltip,
  watchRelease,
} from '../../support/scene';

useDeployment();
test.use({ reducedMotion: 'reduce' });

// Loading the first scene and switching views can block software WebGL for several seconds.
const sceneWait = { timeout: 30_000 };

test('open Mátra and inspect the cutaway, turbine, towers and cooling water pump', async ({
  page,
}) => {
  const nuclear = await openDeployment(page, 'nuclear');
  await page.goto('/plants');
  await openCard(page, nuclear);
  await expect(settled(page)).toBeVisible(sceneWait);
  const shown = Number((await settled(page).innerText()).split(' ')[0]?.replaceAll(',', ''));
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(nuclear.parts);
  const tree = page.getByRole('tree');
  const panel = page.getByRole('complementary', { name: 'Selected assembly' });
  await expect(tree.getByRole('treeitem', { level: 1 })).toHaveCount(11);
  const codes = nuclear.manifest.rootAssemblies.map(({ code }) => code);
  const units = Array.from({ length: 10 }, (_, i) => `UNIT-${String(i + 1).padStart(2, '0')}`);
  expect(codes.sort()).toEqual(['GRID', ...units]);
  const paths = [
    ['UNIT-01', 'NPP-100', 'CTN-101'],
    ['UNIT-01', 'NPP-400', 'TG-401'],
    ['UNIT-01', 'NPP-600', 'CT-601'],
    ['UNIT-01', 'NPP-700', 'CW-701', 'CW-701-P1'],
    ['UNIT-10', 'U10-NPP-400', 'U10-TG-401'],
    ['GRID', 'TR-10'],
  ];
  if (nuclear.fixture === 'demo') paths.push(['GRID', 'ANNEX', 'SMR-16']);
  for (const path of paths) {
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
        await expect(settled(page)).toBeVisible(sceneWait);
      } else {
        if ((await row.getAttribute('aria-expanded')) !== 'true')
          await row.locator('.toggle').click();
        level = await nuclear.get<Schemas['Assembly'][]>(`/assemblies?parentId=${current.id}`);
      }
    }
  }
  await page.getByRole('button', { name: 'Overview' }).click();
  await expect(settled(page)).toBeVisible(sceneWait);
});

test('hover adjacent cooling water bolts without fetching their properties', async ({ page }) => {
  const { path, part } = await openDeployment(page, 'nuclear');
  const inherited = await part('CW-701-P1-DISCHARGE-CHECK-OUT-B1');
  const override = await part('CW-701-P1-DISCHARGE-CHECK-OUT-B2');
  expect(override.definition).toEqual(inherited.definition);
  expect(override.parentAssemblyId).toBe(inherited.parentAssemblyId);
  expect(override.id).not.toBe(inherited.id);
  expect(inherited.definition.code).toBe('PW-HB-M16');
  expect(override.failureProbability.source).toBe('INSTANCE_OVERRIDE');
  expect(override.failureProbability.percent).not.toBe(inherited.failureProbability.percent);
  for (const bolt of [inherited, override]) {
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
  const spare = await nuclear.part('NMA-1001-IMPELLER');
  const heatingSpare = await station.part('MA-701-IMPELLER');
  expect(spare.definition.id).toBe(heatingSpare.definition.id);
  expect(spare.definition.code).toBe('EQ-IMPELLER-200');
  await page.goto(`${nuclear.path}?part=${spare.id}`);
  await expect(inspector(page)).toContainText(spare.instanceCode);
  await expect(settled(page)).toBeVisible(sceneWait);
  const released = await watchRelease(page);
  await inspector(page).getByRole('link', { name: 'Show in catalogue' }).click();
  const occurrences = page.locator('kw-occurrence-list li');
  const here = occurrences.filter({ hasText: nuclear.plant.name });
  await expect(here.filter({ hasText: spare.instanceCode })).toHaveCount(1);
  // Each unit contributes 24 pumps and its workshop spare. Kőris follows the ten units.
  const navigation = page.getByRole('navigation', { name: 'Occurrence pages' });
  for (let first = 1; first <= 250; first += 25) {
    await expect(navigation).toContainText(`${first}–${first + 24}`);
    await navigation.getByRole('button', { name: 'Next' }).click();
  }
  await expect(navigation).toContainText('251–255');
  const there = occurrences.filter({ hasText: station.plant.name });
  await expect(there).toHaveCount(5);
  const link = there.getByRole('link', {
    name: `Show MA-701-IMPELLER in 3D at ${station.plant.name}`,
    exact: true,
  });
  const address = `${station.path}?part=${heatingSpare.id}`;
  await expect(link).toHaveAttribute('href', address);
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
  await expect(page.getByRole('link', { name: /^Open facility / })).toHaveCount(3);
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
    await expect(settled(page)).toBeVisible(sceneWait);
    const released = await watchRelease(page);
    await facilities.click();
    await openCard(page, target);
    await expect.poll(released).toBe(true);
    await expect(settled(page)).toContainText(target.parts.toLocaleString('en'), sceneWait);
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
    await expect(settled(guest)).toBeVisible(sceneWait);
    const extension = await canvas(guest).evaluateHandle((element) =>
      (element as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'),
    );
    await extension.evaluate((lose) => lose?.loseContext());
    const warning = guest.getByText('The browser stopped the 3D view.');
    await expect(warning).toBeVisible();
    await extension.evaluate((lose) => lose?.restoreContext());
    await expect(warning).toBeHidden();
    await expect(settled(guest)).toContainText(nuclear.parts.toLocaleString('en'), sceneWait);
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

test('generation drives the grid, ramps down and resets on a facility switch', async ({ page }) => {
  // SwiftShader shares the CPU with Chromium. The animated frames and two
  // facility switches can take longer than any single scene check in CI.
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 1024, height: 690 });
  const animationWait = { timeout: 45_000 };
  const nuclear = await openDeployment(page, 'nuclear');
  const station = await openDeployment(page, 'station');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(nuclear.path);
  await expect(settled(page)).toBeVisible(sceneWait);
  const panel = page.getByRole('region', { name: 'Energy flow simulation' });
  const power = panel.getByRole('switch', { name: 'Power generation' });
  const output = panel.getByTestId('net-output');
  const energy = panel.getByTestId('session-energy');
  const expand = panel.getByRole('button', { name: 'Expand energy flow' });
  await expect(power).not.toBeChecked();
  await expand.click();
  await expect(output).toHaveText('0.00 GW');
  if (nuclear.fixture === 'demo') {
    await expect(panel.getByTestId('plant-capacity')).toHaveText('24.80 GW maximum');
  }
  await expect(energy).toHaveText('0.0000 GWh');
  await expect(panel.getByRole('img')).toHaveAccessibleName(
    '10 units feed generators connected to the grid',
  );
  const pulses = panel.locator('.pulses');
  await expect(pulses).toHaveCount(0);

  const scene = await captureScene(page);
  const offline = await scene();
  await power.click();
  await expect(power).toBeChecked();
  await expect(output).toHaveText('20.00 GW', animationWait);
  await expect(pulses.locator('path')).toHaveCount(11);
  await expect
    .poll(
      () =>
        pulses.evaluate((g) =>
          g.getAnimations().some((animation) => animation.playState === 'running'),
        ),
      animationWait,
    )
    .toBe(true);
  const online = await scene();
  expect(online.equals(offline)).toBe(false);
  expect((await scene()).equals(online)).toBe(false);
  const initial = parseFloat(await energy.innerText());
  expect(initial).toBeGreaterThan(0);
  await expect
    .poll(async () => parseFloat(await energy.innerText()), animationWait)
    .toBeGreaterThan(initial);
  await panel.getByRole('button', { name: 'Collapse energy flow' }).click();
  await expect(output).toBeHidden();
  await expect(power).toBeChecked();
  await expect(panel.getByTestId('compact-output')).toHaveText('20.00 GW');
  await expand.click();
  await power.click();
  await expect(output).toHaveText('0.00 GW', animationWait);
  await expect(power).not.toBeChecked();
  await expect(pulses).toHaveCount(0);
  await expect.poll(async () => (await scene()).equals(offline), animationWait).toBe(true);
  expect(parseFloat(await energy.innerText())).toBeGreaterThan(initial);

  await power.click();
  await expect(pulses).toBeVisible();
  const facilities = page.getByRole('link', { name: 'Facilities' });
  await facilities.click();
  await openCard(page, station);
  await expect(settled(page)).toBeVisible(sceneWait);
  await expect(panel).toBeHidden();
  await facilities.click();
  await openCard(page, nuclear);
  await expect(power).not.toBeChecked();
  await expand.click();
  await expect(energy).toHaveText('0.0000 GWh');
});

test('energy flows from the plant through the grid to the data centre', async ({ page }) => {
  const nuclear = await openDeployment(page, 'nuclear');
  const station = await openDeployment(page, 'station');
  await page.goto(nuclear.path);
  await expect(settled(page)).toBeVisible({ timeout: 30_000 });
  const network = page.getByRole('region', { name: 'Energy network' });
  const control = (name: string) => network.getByRole('switch', { name, exact: true });
  const power = async (id: string) => parseFloat(await network.getByTestId(id).innerText());
  await expect(control('Nuclear plant')).not.toBeChecked();
  await expect(network.getByTestId('data-centre-power')).toContainText('0.00');

  await control('Nuclear plant').click();
  const plantPanel = page.getByRole('region', { name: 'Energy flow simulation' });
  await expect(plantPanel.getByRole('switch', { name: 'Power generation' })).toBeChecked();
  await expect(network.getByTestId('plant-power')).toContainText('20.00', { timeout: 15_000 });
  await expect.poll(() => power('data-centre-power')).toBeGreaterThan(4);
  await expect(network.getByTestId('grid-losses')).toContainText('0.60');

  // Reduced motion keeps the meters running. Opt in only to energy animation.
  const motion = page.getByRole('button', { name: 'Animate energy' });
  await expect(motion).toHaveAttribute('aria-pressed', 'false');
  await motion.click();
  await expect(motion).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const diagnostics = page.locator('kw-render-diagnostics');
  await expect(diagnostics).toContainText('Animating', sceneWait);
  await motion.click();
  await expect(motion).toHaveAttribute('aria-pressed', 'false');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(motion).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(motion).toHaveAttribute('aria-pressed', 'false');
  await expect(diagnostics).toContainText('Idle', sceneWait);
  await expect(network.getByTestId('plant-power')).toContainText('20.00');

  // Isolate the original towns and data centre before checking their exact split.
  await control('Harbor City supply').click();
  await expect(network.getByTestId('city-power')).toHaveText('0.00 GW supplied', sceneWait);
  const workload = network.getByRole('slider', { name: /Workload/ });
  await expect(workload).toBeVisible();
  await workload.press('Home');
  await expect(network.getByTestId('data-centre-power')).toContainText('1.50');
  await expect(network.getByTestId('region-power')).toContainText('17.90');

  await control('Data centre').click();
  await expect(network.getByTestId('data-centre-power')).toContainText('0.00', { timeout: 15_000 });
  await expect(network.getByTestId('region-power')).toContainText('19.40');

  await control('Power grid').click();
  await expect(control('Nuclear plant')).not.toBeChecked();
  await expect(network.getByTestId('region-power')).toContainText('0.00', { timeout: 15_000 });
  await expect(control('Power grid')).not.toBeChecked();
  const grid = network
    .getByRole('article')
    .filter({ has: page.getByRole('switch', { name: 'Power grid' }) });
  await expect(grid).toContainText('Disconnected');

  await page.goto(station.path);
  await expect(settled(page)).toBeVisible({ timeout: 30_000 });
  await expect(network).toHaveCount(0);
});
