import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  boltOffset,
  JOINT_ID,
  JOINT_POSITION,
} from '../../frontend/src/app/rendering/testing/joint-scene';
import { MockApi } from '../support/mock-api';
import { canvas, locate } from '../support/scene';

const MODEL = 'fc40d91c-9c31-45c5-9296-c134ab94b903';
const DEFINITION = '00000000-0000-4000-8011-000000000001';
const glb = readFileSync(new URL('../../assets/approved/closed-impeller-200.glb', import.meta.url));
const [jx, jy, jz] = JOINT_POSITION;
/** The impeller lies on top of the joint, where its rim is visible. */
const HEIGHT = 0.04;

async function installImpeller(page: Page): Promise<MockApi> {
  const api = await MockApi.install(page, { signedIn: true });
  const { chunk } = api.catalogue;
  const [template] = Object.values(chunk.definitions);
  const [instance] = chunk.instances;
  if (!template || !instance) throw new Error('The joint is empty');
  chunk.definitions[DEFINITION] = {
    ...template,
    id: DEFINITION,
    code: 'IMP-200',
    name: 'Closed impeller 200 mm',
    dimensionsMm: { length: 200, width: 200, height: 42 },
    geometry: { type: 'MODEL_FILE', url: `/api/v1/models/${MODEL}` },
  };
  chunk.instances = [
    ...chunk.instances,
    {
      ...instance,
      id: '00000000-0000-4000-8011-000000000002',
      parentAssemblyId: JOINT_ID,
      definitionId: DEFINITION,
      instanceCode: 'SPARE-IMP-01',
      worldMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, jx, jy + HEIGHT, jz, 1],
    },
  ];
  const [assembly] = api.catalogue.manifest.rootAssemblies;
  const [detail] = chunk.assemblies;
  const [descriptor] = api.catalogue.manifest.rootChunks;
  if (!assembly || !detail || !descriptor) throw new Error('Missing joint metadata');
  const count = chunk.instances.length;
  assembly.descendantPartCount = detail.descendantPartCount = count;
  descriptor.instanceCount = chunk.chunk.instanceCount = count;
  return api;
}

const open = (page: Page, api: MockApi) => page.goto(`/plants/${api.catalogue.plant.id}`);

test('an imported model is hovered and pinned like a generated part', async ({ page }) => {
  const api = await installImpeller(page);
  let downloads = 0;
  api.on(`GET /models/${MODEL}`, (route) => {
    downloads++;
    return route.fulfill({ body: glb, contentType: 'model/gltf-binary' });
  });
  await open(page, api);
  await expect(page.getByText('36 parts shown', { exact: true })).toBeVisible();

  // The front shroud, halfway between the eye and the rim.
  const shroud = await locate(page, api.catalogue.manifest, [jx + 0.075, jy + HEIGHT + 0.028, jz]);
  await page.mouse.move(shroud.x, shroud.y);
  await expect(page.getByRole('tooltip')).toContainText('SPARE-IMP-01');
  await page.mouse.click(shroud.x, shroud.y);
  await expect(page.getByRole('complementary', { name: 'Selected part' })).toContainText(
    'Closed impeller 200 mm',
  );
  expect(downloads).toBe(1);
});

const failures: Record<string, (route: Route) => Promise<void>> = {
  'a failed model download': (route) => MockApi.problem(route, 503, 'SERVICE_UNAVAILABLE'),
  'a file that is not a model': (route) =>
    route.fulfill({ body: 'not a model', contentType: 'model/gltf-binary' }),
  'an incomplete model': (route) =>
    route.fulfill({ body: glb.subarray(0, 4000), contentType: 'model/gltf-binary' }),
};
for (const [failure, respond] of Object.entries(failures)) {
  test(`${failure} leaves the other parts usable`, async ({ page }) => {
    const api = await installImpeller(page);
    api.on(`GET /models/${MODEL}`, respond);
    await open(page, api);
    await expect(page.getByText('35 of 36 parts shown, 1 cannot be shown')).toBeVisible();

    const { x, z } = boltOffset(0);
    const bolt = await locate(page, api.catalogue.manifest, [jx + x, jy + 0.035, jz + z]);
    await page.mouse.move(bolt.x, bolt.y);
    await expect(page.getByRole('tooltip')).toContainText('J-101-B01');
    await expect(canvas(page)).toBeVisible();
  });
}
