import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BOLT_IDS } from '../../frontend/src/app/rendering/testing/joint-scene';
import { credentials, MockApi } from '../support/mock-api';
import { BOLT_M16, HEATING } from '../support/mock-catalogue';

const partsShown = (page: Page) => page.getByText('35 parts shown', { exact: true });

const pages: Record<
  string,
  { path: (plant: string) => string; ready: (page: Page) => Promise<void> }
> = {
  facilities: {
    path: () => '/plants',
    ready: (page) => expect(page.getByRole('link', { name: /^Open / })).toBeVisible(),
  },
  catalogue: {
    path: () => `/catalogue?definition=${BOLT_M16}`,
    ready: (page) => expect(page.locator('kw-occurrence-list li').first()).toBeVisible(),
  },
  'part in 3D': {
    path: (plant) => `/plants/${plant}?part=${BOLT_IDS[1]}`,
    ready: (page) => expect(partsShown(page)).toBeVisible(),
  },
  'assembly in 3D': {
    path: (plant) => `/plants/${plant}?assembly=${HEATING}`,
    ready: (page) => expect(partsShown(page)).toBeVisible(),
  },
  'unknown page': {
    path: () => '/nowhere',
    ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
  },
};

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.html).join(' ')}`);
  expect(found).toEqual([]);
}

test('the login page has no accessibility violations, also with an error', async ({ page }) => {
  const api = await MockApi.install(page);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Enter your username/)).toBeVisible();
  await expectAccessible(page);

  api.signedIn = true;
  api.on('POST /auth/logout', (route) => route.abort());
  await page.goto('/plants');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Retry sign-out' })).toBeVisible();
  await expectAccessible(page);
});

for (const [name, { path, ready }] of Object.entries(pages)) {
  test(`no accessibility violations: ${name}`, async ({ page }) => {
    const api = await MockApi.install(page, { signedIn: true });
    await page.goto(path(api.catalogue.plant.id));
    await ready(page);
    await expectAccessible(page);
  });
}

test('the whole journey works with the keyboard', async ({ page }) => {
  await MockApi.install(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /** Presses Tab until the element has the focus, which also has to be visible. */
  const tabTo = async (name: RegExp, role: 'link' | 'button' | 'treeitem' | 'searchbox') => {
    const target = page.getByRole(role, { name }).first();
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((element) => element === document.activeElement)) {
        const outline = await target.evaluate((element) => {
          // The focus may be marked on a part of the element.
          return [element, ...element.querySelectorAll('*')].some((candidate) => {
            const { outlineStyle, outlineWidth } = getComputedStyle(candidate);
            return outlineStyle !== 'none' && parseFloat(outlineWidth) > 0;
          });
        });
        expect(outline, `${name} shows the focus`).toBe(true);
        return;
      }
      await page.keyboard.press('Tab');
    }
    throw new Error(`${name} cannot be reached with Tab`);
  };

  await page.goto('/login');
  await expect(page.getByLabel('Username')).toBeVisible();
  await page.getByLabel('Username').focus();
  await page.keyboard.type(credentials.username);
  await page.keyboard.press('Tab');
  await page.keyboard.type(credentials.password);
  await page.keyboard.press('Enter');

  await expect(page.getByRole('link', { name: /^Open / })).toBeVisible();
  await tabTo(/^Open /, 'link');
  await page.keyboard.press('Enter');
  await expect(partsShown(page)).toBeVisible();

  await tabTo(/Hot water system/, 'treeitem');
  await page.keyboard.press('Enter');
  const assembly = page.getByRole('complementary', { name: 'Selected assembly' });
  await expect(assembly).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(assembly).toBeHidden();

  await tabTo(/^Catalogue$/, 'link');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
  await tabTo(/^Hex bolt M16/, 'link');
  await page.keyboard.press('Enter');
  await tabTo(/^Show J-101-B05 in 3D/, 'link');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Selected part' })).toContainText(
    'J-101-B05',
  );
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`the camera respects the motion setting: ${reducedMotion}`, async ({ page }) => {
    const api = await MockApi.install(page, { signedIn: true });
    await page.emulateMedia({ reducedMotion });
    await page.goto(`/plants/${api.catalogue.plant.id}?part=${BOLT_IDS[4]}`);
    await expect(partsShown(page)).toBeVisible();
    // Observe the pictures that are drawn between two standing views.
    const { frames, lastMs } = await page.evaluate(async () => {
      const draw = WebGL2RenderingContext.prototype.clear;
      const times = new Set<number>();
      const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      await pause(800);
      let frame = 0;
      const count = () => {
        frame++;
        requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
      const started = performance.now();
      let lastMs = 0;
      WebGL2RenderingContext.prototype.clear = function (mask: number) {
        times.add(frame);
        lastMs = performance.now() - started;
        draw.call(this, mask);
      };
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await pause(1200);
      WebGL2RenderingContext.prototype.clear = draw;
      return { frames: times.size, lastMs };
    });
    expect(frames).toBeGreaterThan(0);
    if (reducedMotion === 'reduce') expect(frames).toBeLessThanOrEqual(3);
    // A movement takes 450 ms. How many pictures fit into it depends on the speed of the computer.
    else expect(lastMs).toBeGreaterThan(400);
  });
}
