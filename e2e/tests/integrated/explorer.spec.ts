import { expect, test } from '@playwright/test';
import { openDeployment, useDeployment } from '../../support/facility';
import { locate } from '../../support/scene';

useDeployment();

const HEAD_HEIGHT_M = 0.01;

test('hovering identifies every real bolt without any request', async ({ page }) => {
  const { path, manifest, allParts } = await openDeployment(page, 'joint');
  const bolts = (await allParts()).filter(({ definition }) => definition.code === 'HB-M16');
  expect(bolts).toHaveLength(8);
  await page.goto(path);
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();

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
