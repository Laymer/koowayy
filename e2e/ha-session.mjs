import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { seedUuid } from '../scripts/fixture.mjs';

// No storage-state files, traces, console dumps or credential-bearing exceptions.
export async function openViewer(origin, plant) {
  const { KOOWAYY_VIEWER_PASSWORD: password, E2E_PASSWORD, ...env } = process.env;
  const browser = await chromium.launch({ env, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ baseURL: origin.href });
  const bolt = plant.code === 'MNP-001' ? 'CW-701-P1-DISCHARGE-CHECK-OUT-B2' : 'J-101-B01';
  const path = '/plants/' + plant.id + '?part=' + seedUuid('instance', bolt, plant.code);
  let logins = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/v1/auth/login') logins++;
  });
  async function check() {
    await page.goto(path);
    await page.getByRole('complementary', { name: 'Selected part' })
      .getByText(bolt, { exact: true }).waitFor();
    // Selection arrives before the linked scene finishes streaming. Start
    // each drill with a settled view, outside the measured recovery window.
    await page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(new URL(page.url()).pathname, '/plants/' + plant.id);
    assert.equal(logins, 1, 'Viewer signed in again');
  }
  try {
    await page.goto('/login');
    await page.getByLabel('Username').fill('viewer');
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/plants');
    await check();
    return {
      check,
      probe: () => page.evaluate(async () => {
        try {
          const r = await fetch('/api/v1/auth/me', { signal: AbortSignal.timeout(1500) });
          return r.ok && (await r.json()).username !== 'viewer' ? 401 : r.status;
        } catch { return 0; }
      }),
      close: () => browser.close(),
    };
  } catch {
    await browser.close();
    throw new Error('HA viewer could not sign in and open the linked bolt');
  }
}
