import { expect, test } from '@playwright/test';
import { stressRoute } from '../../../../scripts/fixture.mjs';
import { openDeployment, useDeployment } from '../../../support/facility';
import { canvas, hoverNearCentre, inspector, settled, tooltip } from '../../../support/scene';

useDeployment();
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

for (const name of ['overview', 'bay', 'bolt'] as const) {
  test(`looks as approved: million-${name}`, async ({ page }) => {
    const { manifest, path } = await openDeployment(page, 'stress-million', { required: true });
    // Validate all 100 tiles, then visit the first destination of the benchmark route.
    const [first] = stressRoute('stress-million', manifest.rootAssemblies);
    if (!first) throw new Error('Empty stress route');
    const { child, bolt } = first;
    const queries = { overview: '', bay: `?assembly=${child.id}`, bolt: `?part=${bolt.id}` };
    await page.goto(path + queries[name]);
    const timeout = 60_000;
    if (name === 'bay') {
      await expect(page.getByRole('heading', { name: child.code, exact: true })).toBeVisible({
        timeout,
      });
    }
    if (name === 'bolt')
      await expect(inspector(page)).toContainText(bolt.instanceCode, { timeout });
    await expect(settled(page)).toContainText('1,000,000', { timeout });
    await page.waitForLoadState('networkidle');
    if (name === 'bolt') await hoverNearCentre(page, bolt.instanceCode);
    await page.mouse.move(0, 0);
    await expect(tooltip(page)).toBeHidden();
    await expect(canvas(page)).toHaveScreenshot(`million-${name}.png`, {
      stylePath: new URL('../hide-overlays.css', import.meta.url).pathname,
      maxDiffPixelRatio: 0.002,
    });
  });
}
