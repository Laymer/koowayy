// Run from the repository root with E2E_BASE_URL and E2E_PASSWORD exported.
import assert from 'node:assert/strict';
import { launchHardwareBrowser } from '../../../e2e/support/hardware-browser.mjs';
import { readOrigin } from '../../../e2e/support/origin.mjs';
import { seedUuid } from '../../../scripts/fixture.mjs';

const { E2E_PASSWORD: password, ...environment } = process.env;
if (!password) throw new Error('Set E2E_PASSWORD');
const baseURL = readOrigin(environment);
const browser = await launchHardwareBrowser(environment);
const select = process.argv.includes('--select');

function observe() {
  const contexts = new Map();
  let created = 0;
  const kinds = ['Buffer', 'Texture', 'Program', 'VertexArray', 'Framebuffer', 'Renderbuffer'];
  const gl = WebGL2RenderingContext.prototype;
  for (const kind of kinds) {
    for (const [action, delta] of [
      ['create', 1],
      ['delete', -1],
    ]) {
      const key = action + kind;
      const original = gl[key];
      gl[key] = function (...args) {
        const result = original.apply(this, args);
        if (!contexts.has(this)) {
          contexts.set(this, Object.fromEntries(kinds.map((k) => [k, 0])));
          created++;
        }
        if (delta === 1 ? result : args[0]) contexts.get(this)[kind] += delta;
        return result;
      };
    }
  }
  window.resources = () => {
    // The browser can dispatch webglcontextlost after the canvas has been detached.
    for (const context of contexts.keys()) {
      if (context.isContextLost()) contexts.delete(context);
    }
    return { created, live: [...contexts.values()] };
  };
}

try {
  const page = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 } });
  await page.addInitScript(observe);
  let pageErrors = 0;
  page.on('pageerror', () => pageErrors++);
  await page.goto('/login');
  try {
    await page.getByLabel('Username').fill(environment.E2E_USERNAME ?? 'viewer');
    await page.getByLabel('Password').fill(password);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/plants');
  } catch {
    throw new Error('Sign-in failed');
  }

  const samples = [];
  const snapshot = () => page.evaluate(() => window.resources());
  const power = page.getByRole('switch', { name: 'Power generation' });
  const facilities = page.getByRole('link', { name: 'Facilities', exact: true });
  for (let cycle = 0; cycle < 10; cycle++) {
    for (const code of ['KDH-001', 'MNP-001']) {
      const card = page.getByRole('listitem').filter({ hasText: code });
      await card.getByRole('link').click();
      await page.mouse.move(10, 10);
      await page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
      await page.waitForLoadState('networkidle');
      if (code === 'MNP-001') {
        assert.equal(await power.getAttribute('aria-checked'), 'false');
        assert.equal(await page.getByTestId('session-energy').innerText(), '0.0000 GWh');
        await power.click();
        await page.waitForFunction(
          () => parseFloat(document.querySelector('[data-testid=net-output]').innerText) > 0,
        );
        await page.waitForTimeout(200);
      } else {
        assert.equal(await power.count(), 0);
      }
      if (select) {
        const part =
          code === 'KDH-001' ? 'MA-701-IMPELLER' : 'U10-CW-701-P1-DISCHARGE-CHECK-OUT-B2';
        await page.evaluate(
          (id) => {
            history.pushState({}, '', location.pathname + '?part=' + id);
            dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
          },
          seedUuid('instance', part, code),
        );
        await page
          .getByRole('complementary', { name: 'Selected part' })
          .getByText(part, { exact: true })
          .waitFor({ timeout: 5000 });
        await page.waitForTimeout(900);
        await page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
      }
      const { created, live } = await snapshot();
      assert.equal(live.length, 1);
      assert.equal(created, samples.length + 1);
      samples.push({ code, created, ...live[0] });
      if (samples.length < 20) await facilities.click();
    }
  }
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login');
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  await page.waitForFunction(() => window.resources().live.length === 0);
  const afterSignOut = await snapshot();
  assert.equal(afterSignOut.created, samples.length);
  assert.equal(pageErrors, 0);
  console.log(JSON.stringify({ select, samples, afterSignOut, pageErrors }, null, 2));
} finally {
  await browser.close();
}
