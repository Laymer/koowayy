import { expect, test } from '@playwright/test';
import { stressRoute } from '../../../scripts/fixture.mjs';
import { openCard, openDeployment, requestedChunks, useDeployment } from '../../support/facility';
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

test('inspect distant bolts, follow a catalogue occurrence and release the stress scene', async ({
  page,
}) => {
  const fixture = process.env['BENCH_FIXTURE'];
  if (fixture !== 'stress' && fixture !== 'stress-million') {
    throw new Error('Set BENCH_FIXTURE to stress or stress-million');
  }
  const deployment = await openDeployment(page, fixture, { required: true });
  const route = stressRoute(fixture, deployment.manifest.rootAssemblies);
  const chunks = new Set<string>();
  let requests = 0;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/')) requests++;
    for (const id of requestedChunks(request.url())) chunks.add(id);
  });
  await page.goto('/plants');
  await openCard(page, deployment);
  await expect(settled(page)).toContainText(deployment.parts.toLocaleString('en'));
  const released = await watchRelease(page);

  for (const { root, child, bolt } of route.slice(0, 2)) {
    const part = await deployment.part(bolt.instanceCode);
    expect(part.definition.code).toBe('PW-HB-M16');
    const tree = page.getByRole('tree');
    await tree.locator(`[data-id="${root.id}"] .toggle`).click();
    await tree.locator(`[data-id="${child.id}"]`).click();
    await expect(page.getByRole('heading', { name: child.code, exact: true })).toBeVisible();
    await expect(settled(page)).toBeVisible();

    // Follow a part link in this same viewer, keeping the previous resident set.
    await page.evaluate((id) => {
      history.pushState({}, '', `${location.pathname}?part=${id}`);
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }, bolt.id);
    await expect(inspector(page)).toContainText(bolt.instanceCode);
    await hoverNearCentre(page, bolt.instanceCode);
    await page.mouse.move(0, 0);
    await expect(tooltip(page)).toBeHidden();
    await page.waitForLoadState('networkidle');
    const before = requests;
    await hoverNearCentre(page, bolt.instanceCode);
    await expect(tooltip(page)).toContainText(`${part.failureProbability.percent}% / year`);
    expect(requests).toBe(before);

    const diagnostics = page.getByRole('button', { name: 'Diagnostics' });
    await diagnostics.click();
    const parts = page.locator('kw-render-diagnostics div').filter({ hasText: 'Parts in memory' });
    const resident = Number((await parts.locator('dd').innerText()).replaceAll(',', ''));
    expect(resident).toBeGreaterThan(0);
    expect(resident).toBeLessThanOrEqual(25000);
    await diagnostics.click();
  }
  expect(chunks.size).toBeGreaterThan(0);
  expect(chunks.size).toBeLessThan(fixture === 'stress' ? 510 : 5100);
  await inspector(page).getByRole('link', { name: 'Show in catalogue' }).click();
  const link = page.locator('kw-occurrence-list a').first();
  const code = await link.innerText();
  await link.click();
  await expect(inspector(page)).toContainText(code);
  await expect(settled(page)).toBeVisible();
  expect(await released()).toBe(false);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(canvas(page)).toHaveCount(0);
  await expect.poll(released).toBe(true);
});
