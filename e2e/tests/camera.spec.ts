import { expect, test, type Page } from '@playwright/test';
import { boltOffset, JOINT_POSITION } from '../../frontend/src/app/rendering/testing/joint-scene';
import { MockApi } from '../support/mock-api';
import { canvas, locate } from '../support/scene';

const BOLTS = 8;
const [jx, jy, jz] = JOINT_POSITION;
const code = (index: number) => `J-101-B0${((index + BOLTS) % BOLTS) + 1}`;
const tooltip = (page: Page) => page.getByRole('tooltip');

async function openJoint(page: Page) {
  const api = await MockApi.install(page, { signedIn: true });
  await page.goto(`/plants/${api.catalogue.plant.id}`);
  await expect(page.getByText('35 parts shown', { exact: true })).toBeVisible();
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  /** Where a bolt head is in the overview, or a place further out from the centre. */
  const boltHead = (index: number, outwards = 1) => {
    const { x, z } = boltOffset(index);
    const { manifest } = api.catalogue;
    return locate(page, manifest, [jx + x * outwards, jy + 0.035, jz + z * outwards]);
  };
  return { box, boltHead };
}

async function drag(page: Page, button: 'left' | 'right', dx: number, dy: number) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  const x = box.x + box.width / 2 - dx / 2;
  const y = box.y + box.height / 2 - dy / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up({ button });
}

test('dragging with the left button orbits around the joint', async ({ page }) => {
  const { box, boltHead } = await openJoint(page);
  // The height of the view is a full turn. An eighth of it moves every bolt to the next place.
  await drag(page, 'left', box.height / BOLTS, 0);
  for (let i = 0; i < BOLTS; i++) {
    const { x, y } = await boltHead(i);
    await page.mouse.move(x, y);
    await expect(tooltip(page)).toContainText(code(i - 1));
  }
});

test('dragging with the right button moves the view with the pointer', async ({ page }) => {
  const { boltHead } = await openJoint(page);
  await drag(page, 'right', 90, -50);
  for (const i of [0, 3, 6]) {
    const { x, y } = await boltHead(i);
    await page.mouse.move(x + 90, y - 50);
    await expect(tooltip(page)).toContainText(code(i));
  }
});

test('the wheel zooms towards the pointer and back', async ({ page }) => {
  const { boltHead } = await openJoint(page);
  const head = await boltHead(2);
  const beside = await boltHead(2, 1.25);
  await page.mouse.move(beside.x, beside.y);
  await expect(tooltip(page)).toBeHidden();

  await page.mouse.move(head.x, head.y);
  await expect(tooltip(page)).toContainText(code(2));
  await page.mouse.wheel(0, -1500);
  // The bolt stays under the pointer and now also covers the place beside it.
  await expect(async () => {
    await page.mouse.move(beside.x, beside.y);
    await expect(tooltip(page)).toContainText(code(2), { timeout: 500 });
  }).toPass();
  await page.mouse.move(head.x, head.y);
  await expect(tooltip(page)).toContainText(code(2));

  await page.mouse.wheel(0, 1500);
  await expect(async () => {
    await page.mouse.move(beside.x, beside.y);
    await expect(tooltip(page)).toBeHidden({ timeout: 500 });
  }).toPass();
});

test('the hover follows the camera while the pointer stands still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { box, boltHead } = await openJoint(page);
  await drag(page, 'left', (3 * box.height) / BOLTS, 0);
  const { x, y } = await boltHead(5);
  await page.mouse.move(x, y);
  await expect(tooltip(page)).toContainText(code(2));
  await page.keyboard.press('Home');
  await expect(tooltip(page)).toContainText(code(5));
});
