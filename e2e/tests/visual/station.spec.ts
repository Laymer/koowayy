import { expect, test, type Page } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import { openDeployment, useDeployment } from '../../support/facility';
import { canvas } from '../../support/scene';

useDeployment();
test.use({ viewport: { width: 1280, height: 720 } });

type Deployment = Awaited<ReturnType<typeof openDeployment>>;

/** Finds an assembly by the codes on the way to it. */
async function assemblyId({ get }: Deployment, codes: readonly string[]): Promise<string> {
  let id = '';
  for (const code of codes) {
    const url = id === '' ? '/assemblies' : `/assemblies?parentId=${id}`;
    const found = (await get<Schemas['Assembly'][]>(url)).find((child) => child.code === code);
    if (!found) throw new Error(`The station has no assembly ${code}`);
    id = found.id;
  }
  return id;
}

async function partId({ allParts }: Deployment, instanceCode: string): Promise<string> {
  const part = (await allParts()).find((candidate) => candidate.instanceCode === instanceCode);
  if (!part) throw new Error(`The station has no part ${instanceCode}`);
  return part.id;
}

/** The camera of each picture follows from the installed data, so it is always the same. */
const views: Record<string, (deployment: Deployment) => Promise<string>> = {
  'facility-overview': () => Promise.resolve(''),
  'pump-station': async (deployment) =>
    `?assembly=${await assemblyId(deployment, ['SYS-300', 'P-301'])}`,
  'heat-exchanger': async (deployment) =>
    `?assembly=${await assemblyId(deployment, ['SYS-200', 'HX-201'])}`,
  'flanged-joint': async (deployment) =>
    `?assembly=${await assemblyId(deployment, ['SYS-100', 'HDR-101', 'HDR-101-CAP'])}`,
  bolt: async (deployment) => `?part=${await partId(deployment, 'J-101-B01')}`,
  'imported-impeller': async (deployment) => {
    const spare = (await deployment.allParts()).find(
      ({ definition, instanceCode }) =>
        definition.geometry.type === 'MODEL_FILE' && !instanceCode.includes('PUMP'),
    );
    if (!spare) throw new Error('The station has no spare impeller');
    return `?part=${spare.id}`;
  },
};

async function openView(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  // Software rendering on CI can need far longer than the usual limit to load the station.
  await expect(page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/)).toBeVisible({
    timeout: 60_000,
  });
  await page.waitForLoadState('networkidle');
}

for (const [name, query] of Object.entries(views)) {
  test(`looks as approved: ${name}`, async ({ page }) => {
    const deployment = await openDeployment(page, 'station', { required: true });
    await openView(page, `${deployment.path}${await query(deployment)}`);
    await expect(canvas(page)).toHaveScreenshot(`${name}.png`, {
      stylePath: new URL('./hide-overlays.css', import.meta.url).pathname,
      maxDiffPixelRatio: 0.002,
    });
  });
}
