// Alternate facilities in the same document. Sample only after logout and context loss,
// when the set of authenticated scene resources must be empty on every pass.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { launchHardwareBrowser } from './support/hardware-browser.mjs';
import { readOrigin } from './support/origin.mjs';
import { seedUuid, verifyFixture } from '../scripts/fixture.mjs';

const { E2E_PASSWORD: password, KOOWAYY_VIEWER_PASSWORD, ...env } = process.env;
const count = Number(env.QA_MEMORY_CYCLES ?? 100);
assert(password && process.argv[2] && Number.isInteger(count) && count >= 2 && count <= 200);
const browser = await launchHardwareBrowser(env);
try {
  const page = await browser.newPage({ baseURL: readOrigin(env), viewport: { width: 1920, height: 1080 } });
  const cdp = await page.context().newCDPSession(page);
  await page.goto('/login');
  const samples = [];
  let renderer;
  const documentId = await page.evaluate(() => performance.timeOrigin);
  const started = performance.now();
  for (let i = 0; i < count; i++) {
    try {
      await page.getByLabel('Username').fill('viewer');
      await page.getByLabel('Password').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('**/plants');
    } catch { throw new Error('Memory check sign-in failed'); }
    const plants = await page.evaluate(async () => (await fetch('/api/v1/plants')).json());
    verifyFixture(plants, 'demo');
    const code = i % 2 ? 'HBC-001' : 'MNP-001';
    const bolt = i % 2 ? 'D09-SUB-MOUNT-4-BOLT' : 'CW-701-P1-DISCHARGE-CHECK-OUT-B2';
    const plant = plants.find(p => p.code === code);
    await page.getByRole('link', { name: 'Open facility ' + plant.name, exact: true }).click();
    await page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
    await page.evaluate(id => {
      history.pushState({}, '', location.pathname + '?part=' + id);
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }, seedUuid('instance', bolt, code));
    await page.getByRole('complementary', { name: 'Selected part' }).getByText(bolt, { exact: true }).waitFor();
    const gl = await page.locator('kw-scene-viewport canvas').evaluateHandle(c => c.getContext('webgl2'));
    const gpu = await gl.evaluate(g => g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL));
    assert(gpu && !/swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i.test(gpu));
    renderer ??= gpu;
    assert.equal(gpu, renderer);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in' }).waitFor();
    await page.waitForFunction(g => g.isContextLost(), gl);
    await gl.dispose();
    assert.equal(await page.locator('kw-scene-viewport').count(), 0);
    assert.equal(await page.evaluate(() => performance.timeOrigin), documentId);
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    const { nodes, documents } = await cdp.send('Memory.getDOMCounters');
    samples.push({ code, nodes, documents, heapMiB: usedSize / 2 ** 20,
      backingMiB: backingStorageSize / 2 ** 20 });
    if ((i + 1) % 10 === 0) console.log('Verified context disposal for', i + 1, 'visits');
  }
  writeFileSync(process.argv[2], JSON.stringify({ renderer, browser: browser.version(),
    elapsedMs: performance.now() - started, samples }, null, 2) + '\n');
} finally {
  await browser.close();
}
