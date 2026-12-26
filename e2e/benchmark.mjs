// Measures the 3D view on real graphics hardware, following section 14.2 of the plan.
// Usage: E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... node benchmark.mjs [report.json]
// BENCH_RUNS, BENCH_ORBIT_SECONDS and BENCH_REPEATS shorten a trial run.
import { existsSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const { E2E_BASE_URL: baseURL = 'http://127.0.0.1:8080', E2E_PASSWORD: password } = process.env;
const username = process.env.E2E_USERNAME ?? 'viewer';
const runs = Number(process.env.BENCH_RUNS ?? 5);
const orbitSeconds = Number(process.env.BENCH_ORBIT_SECONDS ?? 15);
const repeats = Number(process.env.BENCH_REPEATS ?? 10);
if (!password) throw new Error('Set E2E_PASSWORD');

// WSL offers the graphics card to X11 programs through Direct3D.
const wslLibraries = '/usr/lib/wsl/lib';
const wsl = existsSync(wslLibraries) && {
  LD_LIBRARY_PATH: wslLibraries,
  GALLIUM_DRIVER: 'd3d12',
  MESA_D3D12_DEFAULT_ADAPTER_NAME: process.env.MESA_D3D12_DEFAULT_ADAPTER_NAME ?? 'NVIDIA',
};
const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-software-rasterizer',
    ...(wsl ? ['--ozone-platform=x11', '--use-gl=angle', '--use-angle=gl'] : []),
  ],
  env: { ...process.env, ...wsl },
});

/** Runs in the page before the application. Observes WebGL and the frames without changing them. */
function observe() {
  const state = {
    frames: [],
    latencies: [],
    peakCalls: 0,
    peakTriangles: 0,
    calls: 0,
    triangles: 0,
    movedAt: 0,
    alive: { Buffer: 0, Texture: 0, Program: 0, VertexArray: 0, Framebuffer: 0 },
  };
  window.__benchmark = state;
  const gl = WebGL2RenderingContext.prototype;
  const wrap = (name, before) => {
    const original = gl[name];
    gl[name] = function (...args) {
      before(args);
      return original.apply(this, args);
    };
  };
  const draw = (name, countAt, instancesAt) => {
    wrap(name, (args) => {
      state.calls++;
      if (args[0] === 4)
        state.triangles += (args[countAt] / 3) * (instancesAt ? args[instancesAt] : 1);
    });
  };
  draw('drawArrays', 2);
  draw('drawElements', 1);
  draw('drawArraysInstanced', 2, 3);
  draw('drawElementsInstanced', 1, 4);
  for (const kind of Object.keys(state.alive)) {
    wrap(`create${kind}`, () => state.alive[kind]++);
    wrap(`delete${kind}`, ([object]) => object && state.alive[kind]--);
  }
  addEventListener('pointermove', (event) => (state.movedAt ||= event.timeStamp), true);

  const requestFrame = window.requestAnimationFrame.bind(window);
  let previous = 0;
  let current = 0;
  const tick = (time) => {
    previous = current;
    current = time;
    requestFrame(tick);
  };
  requestFrame(tick);
  window.requestAnimationFrame = (callback) =>
    requestFrame((time) => {
      state.calls = 0;
      state.triangles = 0;
      callback(time);
      if (state.calls === 0) return;
      // Time since the previous frame of the browser, whether or not that one drew something.
      const before = current === time ? previous : current;
      if (before) state.frames.push(time - before);
      if (state.movedAt) state.latencies.push(performance.now() - state.movedAt);
      state.movedAt = 0;
      state.peakCalls = Math.max(state.peakCalls, state.calls);
      state.peakTriangles = Math.max(state.peakTriangles, state.triangles);
      state.lastCalls = state.calls;
      state.lastTriangles = state.triangles;
    });
}

const rank = (values, share) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? null;
};
const median = (values) => rank(values, 0.5);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

async function signIn() {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/plants');
  const state = await context.storageState();
  const get = async (path) => (await page.request.get(`/api/v1${path}`)).json();
  const [plant] = await get('/plants');
  const roots = await get(`/plants/${plant.id}/assemblies`);
  // The pump system, or the first one of a facility without it.
  const root = roots.find(({ code }) => code === 'SYS-300') ?? roots[0];
  const children = await get(`/plants/${plant.id}/assemblies?parentId=${root.id}`);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  });
  await context.close();
  return { state, plant, root, children, renderer };
}

async function measure({ state, plant, root, children }) {
  const context = await browser.newContext({
    baseURL,
    storageState: state,
    viewport: { width: 1920, height: 1080 },
  });
  await context.addInitScript(observe);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  let requests = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/')) requests++;
  });
  // Times of the browser's network process. Events arrive in a different order in this process.
  const sceneRequests = new Map();
  await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', ({ requestId, request, timestamp }) => {
    if (request.url.includes('/scene')) sceneRequests.set(requestId, { start: timestamp });
  });
  const finished = ({ requestId, timestamp }) => {
    const request = sceneRequests.get(requestId);
    if (request) request.end = timestamp;
  };
  cdp.on('Network.loadingFinished', finished);
  cdp.on('Network.loadingFailed', finished);
  const mostAtOnce = () => {
    const all = [...sceneRequests.values()];
    return Math.max(
      ...all.map(({ start }) => all.filter((r) => r.start <= start && !(r.end <= start)).length),
    );
  };

  const settled = () => page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
  const take = () =>
    page.evaluate(() => {
      const { frames, latencies } = window.__benchmark;
      window.__benchmark.frames = [];
      window.__benchmark.latencies = [];
      return { frames, latencies };
    });

  await page.goto('/plants');
  const link = page.getByRole('link', { name: `Open facility ${plant.name}` });
  await link.waitFor();
  const start = performance.now();
  await link.click();
  await settled();
  const overviewMs = performance.now() - start;
  await page.waitForTimeout(500);
  await take();

  const box = await page.locator('kw-scene-viewport canvas').boundingBox();
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  const end = performance.now() + orbitSeconds * 1000;
  for (let i = 0; performance.now() < end; i++) {
    await page.mouse.move(centre.x + 300 * Math.sin(i / 60), centre.y + 40 * Math.sin(i / 37));
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  const orbit = await take();

  const items = page.locator('kw-assembly-tree');
  await items.locator(`[data-id="${root.id}"] .toggle`).click();
  const navigation = [];
  const latencies = [];
  const memory = [];
  const visible = { calls: 0, triangles: 0 };
  let hoverRequests = 0;
  for (let repeat = 0; repeat < repeats; repeat++) {
    await items.locator(`[data-id="${children[repeat % children.length].id}"]`).click();
    await page.waitForTimeout(800);
    await page.mouse.move(centre.x, centre.y);
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, -200);
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(500);
    await settled();
    navigation.push(...(await take()).frames);

    const before = requests;
    for (let i = 0; i < 90; i++) {
      await page.mouse.move(centre.x + 350 * Math.sin(i / 11), centre.y + 250 * Math.cos(i / 15));
      await page.waitForTimeout(8);
    }
    hoverRequests += requests - before;
    latencies.push(...(await take()).latencies);
    const last = await page.evaluate(() => window.__benchmark);
    visible.calls = Math.max(visible.calls, last.lastCalls);
    visible.triangles = Math.max(visible.triangles, last.lastTriangles);

    await page.getByRole('button', { name: 'Overview' }).click();
    await page.waitForTimeout(900);
    await settled();
    navigation.push(...(await take()).frames);

    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const estimate = await page
      .locator('kw-render-diagnostics dl > div', { hasText: 'Graphics memory' })
      .locator('dd')
      .textContent();
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    const { alive } = await page.evaluate(() => window.__benchmark);
    memory.push({
      heapMiB: usedSize / 2 ** 20,
      gpuMiB: Number(estimate.replace(/\D/g, '')),
      alive,
    });
    await take();
  }
  const { peakCalls, peakTriangles } = await page.evaluate(() => window.__benchmark);
  await context.close();
  return {
    metrics: {
      'Overview, ms': overviewMs,
      'Orbit, frames per second': 1000 / mean(orbit.frames),
      'Orbit, frame time p95, ms': rank(orbit.frames, 0.95),
      'Navigation, frames per second': 1000 / mean(navigation),
      'Navigation, frame time p95, ms': rank(navigation, 0.95),
      'Hover latency p95, ms': rank(latencies, 0.95),
      'Requests while hovering': hoverRequests,
      'Scene requests at once': mostAtOnce(),
      'Draw calls, close view': visible.calls,
      'Triangles, close view': visible.triangles,
      'Draw calls, single frame with shadows': peakCalls,
      'Triangles, single frame with shadows': peakTriangles,
      'Graphics memory estimate, MiB': Math.max(...memory.map(({ gpuMiB }) => gpuMiB)),
    },
    memory,
  };
}

try {
  const session = await signIn();
  if (!session.renderer || /swiftshader|llvmpipe|software/i.test(session.renderer))
    throw new Error(`No graphics hardware: ${session.renderer}`);
  const results = [];
  for (let run = 0; run < runs; run++) results.push(await measure(session));

  const summary = Object.fromEntries(
    Object.keys(results[0].metrics).map((name) => {
      const values = results.map(({ metrics }) => metrics[name]);
      return [name, { median: median(values), p95: rank(values, 0.95) }];
    }),
  );
  const report = {
    date: new Date().toISOString(),
    renderer: session.renderer,
    browser: browser.version(),
    facility: session.plant.code,
    load: loadavg()[0],
    settings: { runs, orbitSeconds, repeats },
    summary,
    results,
  };
  if (process.argv[2]) writeFileSync(process.argv[2], `${JSON.stringify(report, null, 2)}\n`);
  console.log(`${session.plant.code} on ${session.renderer}, Chromium ${browser.version()}`);
  const round = (value) => Math.round(value * 10) / 10;
  console.table(
    Object.fromEntries(
      Object.entries(summary).map(([name, s]) => [
        name,
        { median: round(s.median), p95: round(s.p95) },
      ]),
    ),
  );
  console.log('Memory after each navigation, first run:');
  console.table(
    results[0].memory.map(({ heapMiB, gpuMiB, alive }) => ({
      'JS heap, MiB': round(heapMiB),
      'graphics, MiB': gpuMiB,
      ...alive,
    })),
  );
} finally {
  await browser.close();
}
