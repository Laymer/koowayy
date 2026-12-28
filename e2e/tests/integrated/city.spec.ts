import { expect, test, type Page } from '@playwright/test';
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
  fromCentre,
  inspector,
  settled,
  tooltip,
  watchRelease,
} from '../../support/scene';

useDeployment();
test.use({ reducedMotion: 'reduce' });

const sceneWait = { timeout: 30_000 };
const network = (page: Page) => page.getByRole('region', { name: 'Energy network' });
const control = (page: Page, name: string) =>
  network(page).getByRole('switch', { name, exact: true });

// Demand changes while the page is running. Read all rounded meters in the same frame.
async function meters(page: Page) {
  return page.getByTestId('city-demand').evaluate(() => {
    const read = (id: string) => {
      const field = document.querySelector(`[data-testid="${id}"]`);
      if (!field) throw new Error(`Missing meter ${id}`);
      return parseFloat(field.textContent);
    };
    return {
      produced: read('plant-power'),
      reserve: read('reserve-power'),
      losses: read('grid-losses'),
      computing: read('data-centre-power'),
      towns: read('region-power'),
      supplied: read('city-power'),
      demand: read('city-demand'),
      shortfall: read('city-shortfall'),
    };
  });
}

function expectBalanced(values: Awaited<ReturnType<typeof meters>>) {
  const { produced, losses, computing, towns, supplied, demand, shortfall } = values;
  for (const value of Object.values(values)) expect(value).toBeGreaterThanOrEqual(0);
  expect(Math.abs(produced - 20 - values.reserve)).toBeLessThan(0.01);
  expect(Math.abs(losses - produced ** 2 * 0.0015)).toBeLessThan(0.01);
  // Five individually rounded readings can differ by up to 0.025 GW in total.
  expect(Math.abs(produced - losses - computing - towns - supplied)).toBeLessThan(0.03);
  expect(Math.abs(demand - supplied - shortfall)).toBeLessThan(0.02);
}

test('open Harbor City, inspect a tower spire and reload a substation anchor', async ({ page }) => {
  const city = await openDeployment(page, 'city');
  await page.goto('/plants');
  await openCard(page, city);
  await expect(settled(page)).toBeVisible(sceneWait);
  const districts = Array.from({ length: 18 }, (_, i) => `D${String(i + 1).padStart(2, '0')}`);
  expect(city.manifest.rootAssemblies.map(({ code }) => code).sort()).toEqual([
    ...districts,
    'INTAKE',
  ]);
  await expect(page.getByRole('treeitem', { level: 1 })).toHaveCount(19);
  const selected = page.getByRole('complementary', { name: 'Selected assembly' });
  await page.getByRole('button', { name: 'City demand', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Harbor City demand' });
  await panel.getByRole('button', { name: 'Districts' }).click();
  await expect(panel.getByRole('link')).toHaveCount(18);
  await panel.getByRole('link', { name: 'Crown Square' }).click();
  await expect(panel).toBeHidden();
  await expect(selected.getByRole('heading', { level: 2 })).toHaveText('D09');
  await expect(settled(page)).toBeVisible(sceneWait);

  const spire = await city.part('D09-B5-T1-SPIRE');
  expect(spire.definition.code).toBe('HC-L2-CROWN-SPIRE');
  await page.goto(`${city.path}?part=${spire.id}`);
  await expect(inspector(page)).toContainText(spire.instanceCode, sceneWait);
  await expect(inspector(page)).toContainText(spire.definition.name);
  const path = page.getByRole('navigation', { name: 'Selected assembly' });
  await expect(path).toContainText('Crown Exchange');

  const bolt = await city.part('D09-SUB-MOUNT-4-BOLT');
  expect(bolt.definition.code).toBe('EQ-ANCHOR-M16-120');
  const address = `${city.path}?part=${bolt.id}`;
  await page.goto(address);
  await expect(inspector(page)).toContainText(bolt.instanceCode, sceneWait);
  await page.reload();
  await expect(page).toHaveURL(address);
  await expect(inspector(page)).toContainText(bolt.definition.name, sceneWait);
  await expect(settled(page)).toBeVisible(sceneWait);
  // The concrete hides the anchor's centre. Aim at its exposed head in the
  // approved harbor-anchor view instead of scanning the slab frame by frame.
  const head = await fromCentre(page, { dx: 0, dy: -0.36 });
  await page.mouse.move(head.x, head.y);
  await expect(tooltip(page).locator('strong')).toHaveText(bolt.instanceCode, sceneWait);
  await expect(tooltip(page)).toContainText(`${bolt.failureProbability.percent}% / year`);
});

test('the city shares available power with the towns and keeps settings across direct links', async ({
  page,
}) => {
  // The round trip loads three WebGL views and captures supply changes.
  // Allow the same software-rendering budget as the generation journey.
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 1024, height: 690 });
  const city = await openDeployment(page, 'city');
  const nuclear = await openDeployment(page, 'nuclear');
  await page.goto(nuclear.path);
  await expect(settled(page)).toBeVisible(sceneWait);
  const grid = network(page);
  const supply = control(page, 'Harbor City supply');
  const power = control(page, 'Nuclear plant');
  const reserve = control(page, 'Automatic reserve');
  const demand = page.getByRole('region', { name: 'Harbor City demand' });
  const openDemand = page.getByRole('button', { name: 'City demand', exact: true });
  const closeDemand = page.getByRole('button', { name: 'Close city demand' });
  const response = demand.getByRole('switch', { name: 'Demand response' });
  const weather = demand.getByRole('combobox', { name: 'Weather' });
  const hour = demand.getByRole('slider', { name: 'Time of day' });
  const electrification = demand.getByRole('slider', { name: 'Electrification' });

  await expect(supply).toBeChecked();
  await expect(power).not.toBeChecked();
  await expect(reserve).toBeChecked();
  const workload = grid.getByRole('slider', { name: /Workload/ });
  await workload.press('End');
  await expect(workload).toHaveValue('100');
  await power.click();
  await expect(grid.getByTestId('plant-power')).toContainText('20.00', sceneWait);
  await openDemand.click();
  await expect(closeDemand).toBeFocused();
  await expect(hour).toHaveValue('16');
  await expect(electrification).toHaveValue('0');
  await expect(response).not.toBeChecked();
  await expect(demand.getByTestId('city-sector')).toHaveCount(9);
  const base = await meters(page);
  expectBalanced(base);
  expect(base.reserve).toBe(0);
  expect(base.supplied).toBeCloseTo(7.05, 2);
  expect(base.shortfall).toBe(0);
  expect(base.towns).toBeGreaterThan(0);

  await hour.press('Home');
  await expect.poll(async () => (await meters(page)).demand).not.toBe(base.demand);
  await hour.fill('16');
  await weather.selectOption({ label: 'Heatwave' });
  await expect.poll(async () => (await meters(page)).demand).toBeGreaterThan(base.demand);
  await electrification.press('End');
  // At peak demand the additional generation must cover the entire shortfall.
  await expect(response).not.toBeChecked();
  await expect(hour).toHaveValue('16');
  await expect(electrification).toHaveValue('100');
  await expect(async () => {
    const peak = await meters(page);
    expectBalanced(peak);
    expect(peak.demand).toBeCloseTo(13.42, 2);
    expect(peak.produced).toBeGreaterThan(23);
    expect(peak.reserve).toBeGreaterThan(3);
    expect(peak.produced).toBeLessThanOrEqual(24.8);
    expect(peak.shortfall).toBe(0);
    expect(peak.supplied).toBe(peak.demand);
  }).toPass(sceneWait);
  await closeDemand.click();
  await reserve.click();
  await expect(reserve).not.toBeChecked();
  await expect(grid.getByTestId('plant-power')).toContainText('20.00', sceneWait);
  await openDemand.click();
  // The towns retain at least one quarter of available power after computing.
  await expect(async () => {
    const peak = await meters(page);
    expectBalanced(peak);
    const available = peak.produced - peak.losses - peak.computing;
    expect(Math.abs(peak.towns - available * 0.25)).toBeLessThan(0.02);
    expect(peak.demand).toBeCloseTo(13.42, 2);
    expect(peak.reserve).toBe(0);
    expect(peak.shortfall).toBeGreaterThan(0);
  }).toPass(sceneWait);
  const peak = await meters(page);
  await response.click();
  await expect.poll(async () => (await meters(page)).demand).toBeLessThan(peak.demand);
  const deferred = parseFloat(await demand.getByTestId('city-deferred').innerText());
  expect(Math.abs(peak.demand - (await meters(page)).demand - deferred)).toBeLessThan(0.02);
  await closeDemand.click();
  await expect(openDemand).toBeFocused();
  await grid.getByRole('button', { name: 'City', exact: true }).click();
  const energy = parseFloat(await grid.getByTestId('city-energy').innerText());
  expect(energy).toBeGreaterThan(0);

  const toCity = page.getByRole('link', { name: 'Open Harbor City', exact: true });
  await expect(toCity).toHaveAttribute('href', city.path);
  const released = await watchRelease(page);
  await toCity.click();
  await expect(page).toHaveURL(city.path);
  await expect(settled(page)).toBeVisible(sceneWait);
  await expect.poll(released).toBe(true);
  await expect(power).toBeChecked();
  await expect(reserve).not.toBeChecked();
  await expect(grid.getByTestId('plant-power')).toContainText('20.00');
  await expect
    .poll(async () => parseFloat(await grid.getByTestId('city-energy').innerText()))
    .toBeGreaterThan(energy);
  await openDemand.click();
  await expect(response).toBeChecked();
  await expect(weather.locator('option:checked')).toHaveText('Heatwave');
  await expect(electrification).toHaveValue('100');
  const restored = await meters(page);
  expectBalanced(restored);
  await closeDemand.click();

  const scene = await captureScene(page);
  const supplied = await scene();
  await supply.click();
  await expect(grid.getByTestId('city-power')).toHaveText('0.00 GW supplied', sceneWait);
  await expect.poll(async () => (await scene()).equals(supplied), sceneWait).toBe(false);
  await openDemand.click();
  const disconnected = await meters(page);
  expectBalanced(disconnected);
  expect(disconnected.supplied).toBe(0);
  expect(disconnected.shortfall).toBe(disconnected.demand);
  expect(disconnected.towns).toBeGreaterThan(restored.towns);
  await closeDemand.click();
  const toPlant = page.getByRole('link', { name: 'Open Mátra', exact: true });
  await expect(toPlant).toHaveAttribute('href', nuclear.path);
  const cityReleased = await watchRelease(page);
  await toPlant.click();
  await expect(page).toHaveURL(nuclear.path);
  await expect(settled(page)).toBeVisible(sceneWait);
  await expect.poll(cityReleased).toBe(true);
  await expect(supply).not.toBeChecked();
  await expect(power).toBeChecked();
  await supply.click();
  await expect
    .poll(async () => parseFloat(await grid.getByTestId('city-power').innerText()))
    .toBeGreaterThan(0);
});

test('signing out of a live city clears its viewer, energy and supply settings', async ({
  page,
  browser,
}) => {
  const city = await openDeployment(page, 'city');
  // Signing out must not invalidate the setup session used by the rest of the suite.
  const guest = await browser.newPage({
    storageState: { cookies: [], origins: [] },
    reducedMotion: 'reduce',
  });
  try {
    await guest.goto(city.path);
    await signIn(guest, username, password);
    await expect(settled(guest)).toBeVisible(sceneWait);
    const plant = control(guest, 'Nuclear plant');
    const supply = control(guest, 'Harbor City supply');
    await plant.click();
    await expect(network(guest).getByTestId('plant-power')).toContainText('20.00', sceneWait);
    await supply.click();
    await expect(supply).not.toBeChecked();
    const released = await watchRelease(guest);
    await guest.getByRole('button', { name: 'Sign out' }).click();
    await expect(guest).toHaveURL(/\/login$/);
    await expect.poll(released).toBe(true);
    await expect(canvas(guest)).toHaveCount(0);
    expect((await guest.request.get(`${city.api}/scene`)).status()).toBe(401);
    await guest.goto(city.path);
    await signIn(guest, username, password);
    await expect(settled(guest)).toBeVisible(sceneWait);
    await expect(plant).not.toBeChecked();
    await expect(supply).toBeChecked();
    await expect(network(guest).getByTestId('city-energy')).toContainText('0.0000');
  } finally {
    await guest.close();
  }
});

test('city demand never hides keyboard focus at 200% zoom and closes with Escape', async ({
  page,
}) => {
  // The CSS viewport of a 1920 × 1080 Chromium desktop at 200% zoom.
  await page.setViewportSize({ width: 960, height: 496 });
  const city = await openDeployment(page, 'city');
  await page.goto(city.path);
  await expect(settled(page)).toBeVisible(sceneWait);
  const panel = page.getByRole('region', { name: 'Harbor City demand' });
  const opener = page.getByRole('button', { name: 'City demand', exact: true });
  const close = panel.getByRole('button', { name: 'Close city demand' });
  const supply = control(page, 'Harbor City supply');
  const workload = network(page).getByRole('slider', { name: 'Workload' });
  const uncovered = () =>
    page.evaluate(() => {
      const control = document.activeElement;
      if (!control) return false;
      const { x, y, width, height } = control.getBoundingClientRect();
      const top = document.elementFromPoint(x + width / 2, y + height / 2);
      return control.contains(top);
    });
  const openWithKeyboard = async () => {
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(close).toBeFocused();
  };

  // The panel stays open beside a visible control, and Escape works from there.
  await openWithKeyboard();
  await page.keyboard.press('Shift+Tab');
  await expect(supply).toBeFocused();
  await expect(panel).toBeVisible();
  expect(await uncovered()).toBe(true);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();

  // Backwards onto a covered control.
  await openWithKeyboard();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(panel).toBeHidden();
  await expect(workload).toBeFocused();
  expect(await uncovered()).toBe(true);

  // Forwards onto a covered control, from above the network.
  await openWithKeyboard();
  const power = page.getByRole('switch', { name: 'Power generation' });
  await power.focus();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(panel).toBeHidden();
  await expect(page.getByRole('link', { name: 'Open Mátra', exact: true })).toBeFocused();
  expect(await uncovered()).toBe(true);

  // Forwards through the whole panel and off the end of the page.
  await openWithKeyboard();
  await expect(async () => {
    await page.keyboard.press('Tab');
    expect(await panel.evaluate((region) => region.contains(document.activeElement))).toBe(false);
  }).toPass();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();

  // Folding the meters moves the focused button behind the panel at this size.
  await page.setViewportSize({ width: 640, height: 360 });
  await openWithKeyboard();
  const fold = network(page).getByRole('button', { name: /network meters/ });
  await fold.focus();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
  await expect(fold).toBeFocused();
  expect(await uncovered()).toBe(true);
  await page.keyboard.press('Enter');

  // At this width the panel covers part of its opener. A click on the rest must not reopen it.
  await page.setViewportSize({ width: 800, height: 496 });
  await openWithKeyboard();
  const box = await opener.boundingBox();
  if (!box) throw new Error('Missing City demand button');
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
  await expect(panel).toBeHidden();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');

  // With an inspector below a short 3D view, the panel also reaches the energy flow and the toolbar.
  await page.setViewportSize({ width: 683, height: 384 });
  await openWithKeyboard();
  await panel.getByRole('button', { name: 'Districts' }).click();
  await panel.getByRole('link', { name: 'Crown Square' }).click();
  await expect(page.getByRole('complementary', { name: 'Selected assembly' })).toBeVisible();
  for (const name of ['Overview', 'Diagnostics', 'Expand energy flow']) {
    const covered = page.getByRole('button', { name, exact: true });
    await openWithKeyboard();
    await covered.focus();
    await expect(panel, name).toBeHidden();
    await expect(covered).toBeFocused();
    expect(await uncovered(), name).toBe(true);
  }
});
