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
  'pump-station': assembly('SYS-300', 'P-301'),
  'heat-exchanger': assembly('SYS-200', 'HX-201'),
  'flanged-joint': assembly('SYS-100', 'HDR-101', 'HDR-101-CAP'),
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

function assembly(...codes: string[]) {
  return async (deployment: Deployment) => `?assembly=${await assemblyId(deployment, codes)}`;
}

const nuclearViews: typeof views = {
  'matra-harbor-network': () => Promise.resolve(''),
  'matra-overview': () => Promise.resolve(''),
  'matra-unit': assembly('UNIT-01'),
  'matra-grid': assembly('GRID', 'TR-01'),
  'matra-containment': assembly('UNIT-01', 'NPP-100', 'CTN-101'),
  'matra-vessel': assembly('UNIT-01', 'NPP-200', 'RV-201'),
  'matra-steam': assembly('UNIT-01', 'NPP-300', 'SG-301'),
  'matra-turbine': assembly('UNIT-01', 'NPP-400', 'TG-401'),
  'matra-towers': assembly('UNIT-01', 'NPP-600'),
  'matra-pump': assembly('UNIT-01', 'NPP-700', 'CW-701', 'CW-701-P1', 'CW-701-P1-PUMP'),
  'matra-bolt': async ({ part }) => `?part=${(await part('CW-701-P1-DISCHARGE-CHECK-OUT-B2')).id}`,
};

const cityViews: typeof views = {
  'harbor-overview': () => Promise.resolve(''),
  'harbor-district': assembly('D09'),
  'harbor-anchor': async ({ part }) => `?part=${(await part('D09-SUB-MOUNT-4-BOLT')).id}`,
};

async function openView(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  if (path.includes('?')) {
    const name = path.includes('?part=') ? 'Selected part' : 'Selected assembly';
    await expect(
      page.getByRole('complementary', { name }).getByRole('heading', { level: 2 }),
    ).toBeVisible({ timeout: 60_000 });
  }
  // Software rendering on CI can need far longer than the usual limit to load the station.
  await expect(page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/)).toBeVisible({
    timeout: 60_000,
  });
  await page.waitForLoadState('networkidle');
}

for (const [fixture, pictures] of [
  ['station', views],
  ['nuclear', nuclearViews],
  ['city', cityViews],
] as const) {
  for (const [name, query] of Object.entries(pictures)) {
    test(`looks as approved: ${name}`, async ({ page }) => {
      const deployment = await openDeployment(page, fixture, { required: true });
      await openView(page, `${deployment.path}${await query(deployment)}`);
      if (name === 'matra-overview' && deployment.fixture === 'demo') {
        await page
          .getByRole('group', { name: 'Assembly site' })
          .getByRole('button', { name: 'Mátra' })
          .click();
        await page.waitForLoadState('networkidle');
      }
      await expect(canvas(page)).toHaveScreenshot(`${name}.png`, {
        stylePath: new URL('./hide-overlays.css', import.meta.url).pathname,
        maxDiffPixelRatio: 0.002,
      });
    });
  }
}
