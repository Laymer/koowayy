import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { MockApi } from '../support/mock-api';
import { BOLT_M16 } from '../support/mock-catalogue';
import { settledPicture } from './settled-picture';

const glb = readFileSync(new URL('../../assets/approved/closed-impeller-200.glb', import.meta.url));
const preview = (page: Page) => page.getByRole('img', { name: 'Preview of Hex bolt M16' });

/** Largest distance in pixels between the same edges of two silhouettes. */
const edgeShift = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((edge, i) => Math.abs(edge - (b[i] ?? 0))));

/** First and last column and row that the component covers, whatever its colour. */
function silhouette(page: Page, picture: Buffer): Promise<number[]> {
  return page.evaluate(
    async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const { width, height } = image;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('No 2D canvas');
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, width, height);
      const covered = [width, height, 0, 0];
      for (let y = 4; y < height - 4; y++) {
        for (let x = 4; x < width - 4; x++) {
          const at = (y * width + x) * 4;
          const background = (4 * width + 4) * 4;
          const difference = [0, 1, 2].reduce(
            (sum, i) => sum + Math.abs((pixels[at + i] ?? 0) - (pixels[background + i] ?? 0)),
            0,
          );
          if (difference < 60) continue;
          covered[0] = Math.min(covered[0] ?? 0, x);
          covered[1] = Math.min(covered[1] ?? 0, y);
          covered[2] = Math.max(covered[2] ?? 0, x);
          covered[3] = Math.max(covered[3] ?? 0, y);
        }
      }
      return covered;
    },
    picture.toString('base64'),
  );
}

test('the details show the component, which turns with the pointer', async ({ page }) => {
  await MockApi.install(page, { signedIn: true });
  await page.goto('/catalogue');
  await page.getByRole('link', { name: 'Hex bolt M16' }).first().click();
  // Wait for the component and its material, so that only the drag can change the picture.
  await expect(
    page.getByRole('complementary', { name: 'Component details' }).locator('.swatch'),
  ).toBeVisible();
  await expect
    .poll(async () => (await preview(page).screenshot()).length)
    .toBeGreaterThan(3000);
  const before = await settledPicture(preview(page));
  const box = await preview(page).boundingBox();
  if (!box) throw new Error('The preview is not visible');

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const after = await settledPicture(preview(page));
  expect(after.equals(before)).toBe(false);
  expect(after.length).toBeGreaterThan(3000); // The component is still in the view.
});

test('a component that fails does not leave the previous one in the preview', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const definition = api.catalogue.respond(
    new URL(`http://localhost/api/v1/catalogue/definitions/${BOLT_M16}`),
  ) as { geometry: unknown };
  definition.geometry = { type: 'MODEL_FILE', url: '/api/v1/models/missing' };
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  api.on('GET /models/missing', async (route) => {
    await answered;
    await MockApi.problem(route, 503, 'SERVICE_UNAVAILABLE');
  });
  const details = page.getByRole('complementary', { name: 'Component details' });
  const canvas = details.locator('canvas');
  /** An empty view has a single colour, so its picture is much smaller. */
  const size = async () =>
    // The message about a failure lies over the canvas and is not part of its picture.
    (await canvas.screenshot({ style: 'kw-geometry-preview p { visibility: hidden !important; }' }))
      .length;

  await page.goto('/catalogue?q=m1');
  await page.getByRole('link', { name: 'Hex bolt M14' }).click();
  await expect.poll(size).toBeGreaterThan(3000);

  await page.getByRole('link', { name: 'Hex bolt M16' }).click();
  await expect(preview(page)).toBeVisible();
  await expect.poll(size).toBeLessThan(2000);
  answer();
  await expect(details.getByText('The preview cannot be shown.')).toBeVisible();
  expect(await size()).toBeLessThan(2000);
  await expect(details.getByRole('listitem')).toHaveCount(8);

  await page.getByRole('link', { name: 'Hex bolt M14' }).click();
  await expect.poll(size).toBeGreaterThan(3000);
  await expect(details.getByText('The preview cannot be shown.')).toBeHidden();
});

test('a material that arrives late does not load or move the component again', async ({ page }) => {
  const api = await MockApi.install(page, { signedIn: true });
  const definition = api.catalogue.respond(
    new URL(`http://localhost/api/v1/catalogue/definitions/${BOLT_M16}`),
  ) as { geometry: unknown; materialId: string };
  const materials = api.catalogue.respond(
    new URL('http://localhost/api/v1/catalogue/materials'),
  ) as { id: string }[];
  definition.geometry = { type: 'MODEL_FILE', url: '/api/v1/models/impeller' };
  definition.materialId = materials[0]?.id ?? '';
  let downloads = 0;
  api.on('GET /models/impeller', (route) => {
    downloads++;
    return route.fulfill({ body: glb, contentType: 'model/gltf-binary' });
  });
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  api.on('GET /catalogue/materials', async (route) => {
    await answered;
    await route.fulfill({ json: materials });
  });
  await page.goto(`/catalogue?definition=${BOLT_M16}`);
  const details = page.getByRole('complementary', { name: 'Component details' });
  await expect
    .poll(async () => (await preview(page).screenshot()).length)
    .toBeGreaterThan(5000);
  const front = await silhouette(page, await settledPicture(preview(page)));
  const box = await preview(page).boundingBox();
  if (!box) throw new Error('The preview is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height, { steps: 5 });
  await page.mouse.up();
  const grey = await settledPicture(preview(page));
  const turned = await silhouette(page, grey);
  // Far more than the tolerance below, so going back to the first position would be noticed.
  expect(edgeShift(turned, front)).toBeGreaterThan(10);
  await expect(details.locator('.swatch')).toBeHidden();
  expect(downloads).toBe(1);

  answer();
  await expect(details.locator('.swatch')).toBeVisible();
  await expect
    .poll(async () => (await preview(page).screenshot()).equals(grey))
    .toBe(false);
  const coloured = await silhouette(page, await settledPicture(preview(page)));
  // The new colour changes the smoothed pixels at the edges, but not the position.
  expect(edgeShift(coloured, turned)).toBeLessThanOrEqual(2);
  expect(downloads).toBe(1);
});
