// Creates the pictures and the walkthrough video of the user guide from a running station.
// Usage: E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... node capture-guide.mjs
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHardwareBrowser } from './support/hardware-browser.mjs';
import { readOrigin } from './support/origin.mjs';

// The browser process does not need the password.
const { E2E_PASSWORD: password, ...environment } = process.env;
const username = environment.E2E_USERNAME ?? 'viewer';
if (!password) throw new Error('Set E2E_PASSWORD');
const baseURL = readOrigin(environment);

const output = fileURLToPath(new URL('../frontend/docs/guide/', import.meta.url));
const videos = await mkdtemp(join(tmpdir(), 'koowayy-guide-'));
const size = { width: 1280, height: 720 };
await mkdir(output, { recursive: true });

const browser = await launchHardwareBrowser(environment);

/** Shows where the pointer is, because videos do not contain it. */
function showPointer() {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.style.cssText =
      'position:fixed;z-index:9999;width:18px;height:18px;margin:-9px;border-radius:50%;' +
      'border:2px solid #fff;background:#0006;pointer-events:none;left:-50px';
    document.body.append(dot);
    const follow = ({ clientX, clientY, buttons }) => {
      dot.style.left = `${clientX}px`;
      dot.style.top = `${clientY}px`;
      dot.style.background = buttons ? '#3cc4b4' : '#0006';
    };
    for (const type of ['pointermove', 'pointerdown', 'pointerup']) {
      addEventListener(type, follow, true);
    }
  });
}

/** The steps of the user guide. Pauses are for the people who watch the video. */
async function walkthrough(page, { picture, pause, glide }) {
  const station = page.getByRole('listitem').filter({ hasText: 'KDH-001' }).getByRole('link');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const row = (name) => page.getByRole('treeitem', { name }).first();
  const settle = async () => {
    await page.getByText(/^[\d,]+( of [\d,]+)? parts shown/).waitFor();
    await page.waitForTimeout(900);
  };
  const click = async (target) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await glide(box.x + Math.min(box.width / 2, 120), box.y + Math.min(box.height / 2, 14));
    await page.mouse.down();
    await page.mouse.up();
  };

  await page.goto('/login');
  await picture('login');
  try {
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill(password);
    await pause();
    await click(page.getByRole('button', { name: 'Sign in' }));
    await station.waitFor();
  } catch {
    // The original error can contain the text typed into the fields.
    throw new Error('Could not sign in with E2E_USERNAME and E2E_PASSWORD');
  }
  await pause();
  await picture('facilities');

  await click(station);
  await settle();
  await pause();
  await picture('overview');

  await click(row(/^Secondary circulation/));
  await settle();
  await page.keyboard.press('ArrowRight');
  await click(row(/P-301/));
  await settle();
  await page.keyboard.press('ArrowRight');
  await click(row(/^Centrifugal pump/));
  await settle();
  await pause();
  const view = await page.locator('canvas').boundingBox();
  const centre = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
  await glide(centre.x, centre.y);
  await page.mouse.down();
  await glide(centre.x - 160, centre.y + 30);
  await page.mouse.up();
  await settle();

  const tooltip = page.getByRole('tooltip');
  for (const [dx, dy] of [
    [0, 0],
    [-60, 20],
    [60, 20],
    [0, 60],
    [0, -60],
    [-120, 0],
    [120, 0],
  ]) {
    await glide(centre.x + dx, centre.y + dy);
    await page.waitForTimeout(150);
    if (await tooltip.isVisible()) break;
  }
  await tooltip.waitFor();
  await pause();
  await picture('hover');
  await page.mouse.dblclick(...(await page.evaluate(() => globalThis.guidePointer)));
  await page.getByRole('complementary', { name: 'Selected part' }).waitFor();
  await settle();
  await pause();
  await picture('part');

  await click(page.getByRole('link', { name: 'Catalogue', exact: true }));
  await page.getByLabel('Search').pressSequentially('EQ-IMPELLER-200', { delay: 40 });
  await page.getByText('1–1 of 1 components').waitFor();
  await click(page.getByRole('link', { name: 'Closed impeller 200 mm' }));
  const preview = page.getByRole('img', { name: /^Preview of/ });
  await preview.locator('canvas').waitFor();
  await page.waitForTimeout(600);
  await picture('catalogue');
  const box = await preview.boundingBox();
  await glide(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await glide(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await page.mouse.up();
  await pause();

  // The shared catalogue lists the nuclear units before the five Kőris occurrences.
  const spare = page.locator('kw-occurrence-list').getByText('MA-701-IMPELLER', { exact: true });
  const next = page
    .getByRole('navigation', { name: 'Occurrence pages' })
    .getByRole('button', { name: 'Next' });
  await page.locator('kw-occurrence-list li').first().waitFor();
  while (!(await spare.isVisible()) && (await next.isVisible()) && (await next.isEnabled())) {
    const first = page.locator('kw-occurrence-list li a').first();
    const before = await first.innerText();
    await next.click();
    await page
      .locator('kw-occurrence-list')
      .getByText(before, { exact: true })
      .waitFor({ state: 'hidden' });
    await first.waitFor();
  }
  await click(spare);
  await page.getByRole('complementary', { name: 'Selected part' }).waitFor();
  await settle();
  await pause();
  await picture('occurrence');
  await click(button('Overview'));
  await settle();
  await pause();
}

function tools(page, { pictures, speed }) {
  let at = [0, 0];
  return {
    picture: async (name) => {
      if (pictures) await page.screenshot({ path: join(output, `${name}.png`) });
    },
    pause: () => page.waitForTimeout(1500 * speed),
    glide: async (x, y) => {
      const steps = Math.max(1, Math.round(35 * speed));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await page.mouse.move(at[0] + (x - at[0]) * t, at[1] + (y - at[1]) * t);
        await page.waitForTimeout(8);
      }
      at = [x, y];
      await page.evaluate((point) => (globalThis.guidePointer = point), at);
    },
  };
}

async function recordGeneration() {
  const login = await browser.newPage({ baseURL });
  await login.goto('/login');
  try {
    await login.getByLabel('Username').fill(username);
    await login.getByLabel('Password').fill(password);
    await login.keyboard.press('Enter');
    await login.waitForURL('**/plants');
  } catch {
    throw new Error('Could not sign in with E2E_USERNAME and E2E_PASSWORD');
  }
  const storageState = await login.context().storageState();
  await login.close();
  const viewport = { width: 1600, height: 1000 };
  const film = await browser.newContext({
    baseURL,
    storageState,
    viewport,
    recordVideo: { dir: videos, size: viewport },
  });
  await film.addInitScript(showPointer);
  const page = await film.newPage();
  const { glide, pause } = tools(page, { pictures: false, speed: 1 });
  const press = async (target) => {
    await target.waitFor();
    const box = await target.boundingBox();
    await glide(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
  };
  await page.goto('/plants');
  await press(page.getByRole('listitem').filter({ hasText: 'MNP-001' }).getByRole('link'));
  await page.getByText(/parts shown$/).waitFor();
  const power = page.getByRole('switch', { name: 'Power generation' });
  const status = page.getByTestId('net-output');
  await press(power);
  await status.filter({ hasText: '20.00 GW' }).waitFor();
  await pause();
  await press(page.getByRole('treeitem', { name: /^Generating unit 01/ }).first());
  await page.getByText(/parts shown$/).waitFor();
  await pause();
  await press(page.getByRole('button', { name: 'Overview', exact: true }));
  await pause();
  await press(power);
  await status.filter({ hasText: /^\s*0\.00 GW/ }).waitFor();
  await pause();
  await film.close();
  await page.video().saveAs(join(output, 'matra.webm'));
}

async function recordStation() {
  // Without motion, so that the pictures show the final camera position.
  const still = await browser.newContext({ baseURL, viewport: size, reducedMotion: 'reduce' });
  const stillPage = await still.newPage();
  await walkthrough(stillPage, tools(stillPage, { pictures: true, speed: 0.1 }));
  await stillPage.setViewportSize({ width: 390, height: 844 });
  await stillPage.goBack();
  await stillPage
    .getByRole('img', { name: /^Preview of/ })
    .locator('canvas')
    .waitFor();
  await stillPage.waitForTimeout(600);
  await stillPage.screenshot({ path: join(output, 'phone.png') });
  await still.close();

  const film = await browser.newContext({
    baseURL,
    viewport: size,
    recordVideo: { dir: videos, size },
  });
  await film.addInitScript(showPointer);
  const page = await film.newPage();
  await walkthrough(page, tools(page, { pictures: false, speed: 1 }));
  await film.close();
  await page.video().saveAs(join(output, 'walkthrough.webm'));
}

try {
  if (process.argv.includes('--matra')) await recordGeneration();
  else await recordStation();
} finally {
  await browser.close();
  await rm(videos, { recursive: true, force: true });
}
