import { expect, test } from '@playwright/test';
import type { Schemas } from '../../support/examples';
import { signIn } from '../../support/login';
import { locate } from '../../support/scene';

const password = process.env['E2E_PASSWORD'];
const username = process.env['E2E_USERNAME'] ?? 'viewer';
const HEAD_HEIGHT_M = 0.01;

test.skip(!password, 'E2E_PASSWORD is not set');

test('hovering identifies every real bolt without any request', async ({ page }) => {
  await page.goto('/plants');
  await signIn(page, username, password ?? '');
  await page.getByRole('link', { name: /^Open / }).click();
  await expect(page.getByText('35 parts loaded', { exact: true })).toBeVisible();

  const scene = `/api/v1${new URL(page.url()).pathname}/scene`;
  const manifest = (await (await page.request.get(scene)).json()) as Schemas['SceneManifest'];
  const chunks = await Promise.all(
    manifest.rootChunks.map(async ({ id }) => {
      const url = `${scene}/chunks/${id}?revision=${manifest.sceneRevision}`;
      return (await (await page.request.get(url)).json()) as Schemas['SceneChunk'];
    }),
  );
  const bolts = chunks.flatMap(({ definitions, instances }) =>
    instances.filter(({ definitionId }) => definitions[definitionId]?.code === 'HB-M16'),
  );
  expect(bolts).toHaveLength(8);

  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  for (const { instanceCode, worldMatrix, failureProbability } of bolts) {
    const [x = 0, y = 0, z = 0] = worldMatrix.slice(12);
    const pointer = await locate(page, manifest, [x, y + HEAD_HEIGHT_M, z]);
    await page.mouse.move(pointer.x, pointer.y);
    await expect(page.getByRole('tooltip')).toContainText(instanceCode);
    await expect(page.getByRole('tooltip')).toContainText(`${failureProbability.percent}% / year`);
  }
  expect(requests).toEqual([]);
});
