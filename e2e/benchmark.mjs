// Measures the 3D view on real graphics hardware, following section 14.2 of the plan.
// Usage: BENCH_FIXTURE=demo BENCH_PLANT=MNP-001 E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... node benchmark.mjs [report.json]
// See README.md for the settings, the meaning of the numbers and their limits.
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { launchHardwareBrowser } from './support/hardware-browser.mjs';
import { authenticate, isSceneRequest, peerCount, withPeers } from './support/benchmark-peers.mjs';
import { seedUuid, stressRoute, verifyBrowserBenchmark } from '../scripts/fixture.mjs';
import { residentDigest } from './support/resident-chunks.mjs';
import { readOrigin } from './support/origin.mjs';

const VIEWPORT = { width: 1920, height: 1080 };
const BOLT_DEFINITION = 'PW-HB-M16';
const WHEEL_EVENTS = 72;
const WHEEL_DELTA = -32.5;
const HOVERS = 10;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i;
/** In the page header, so outside the 3D view. */
const AWAY = [10, 10];

// The browser process does not need the password.
const { E2E_PASSWORD: password, E2E_USERNAME: username = 'viewer', ...environment } = process.env;
delete environment.KOOWAYY_VIEWER_PASSWORD;
delete environment.KOOWAYY_VIEWER_USERNAME;
if (!password) throw new Error('Set E2E_PASSWORD');
const baseURL = readOrigin(environment);
const settings = {
  runs: readInteger('BENCH_RUNS', 5, 20),
  orbitSeconds: readInteger('BENCH_ORBIT_SECONDS', 15, 60),
  repeats: readInteger('BENCH_REPEATS', 10, 100),
  peers: peerCount(environment),
};

function readInteger(name, standard, maximum) {
  const value = Number(environment[name] ?? standard);
  if (!Number.isInteger(value) || value < 1 || value > maximum)
    throw new Error(`${name} must be a whole number from 1 to ${maximum}`);
  return value;
}

/** Runs in the page before the application. Observes WebGL, frames, input and the tooltip. */
function observe() {
  const noSamples = () => ({ draws: [], moves: [], wheels: [], hovers: [] });
  let samples = noSamples();
  let calls = 0;
  let triangles = 0;
  let movedAt = 0;
  const state = {
    /** Returns the times collected since the previous call. */
    take: () => {
      const taken = samples;
      samples = noSamples();
      return taken;
    },
    /** Only a tooltip with this code counts as a hover. */
    hoverTarget: null,
    last: { calls: 0, triangles: 0 },
    frames: [],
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
  const countDraws = (name, countAt, instancesAt) => {
    wrap(name, (args) => {
      calls++;
      if (args[0] === WebGL2RenderingContext.TRIANGLES)
        triangles += (args[countAt] / 3) * (instancesAt ? args[instancesAt] : 1);
    });
  };
  countDraws('drawArrays', 2);
  countDraws('drawElements', 1);
  countDraws('drawArraysInstanced', 2, 3);
  countDraws('drawElementsInstanced', 1, 4);
  // One command that draws many groups, each with a number of indexes and of instances.
  const getExtension = gl.getExtension;
  const observed = new WeakSet();
  gl.getExtension = function (name) {
    const extension = getExtension.call(this, name);
    if (name !== 'WEBGL_multi_draw' || !extension || observed.has(extension)) return extension;
    observed.add(extension);
    const draw = extension.multiDrawElementsInstancedWEBGL;
    extension.multiDrawElementsInstancedWEBGL = function (...args) {
      const [, counts, countsAt, , , , instances, instancesAt, size] = args;
      calls++;
      for (let i = 0; i < size; i++)
        triangles += (counts[countsAt + i] / 3) * instances[instancesAt + i];
      return draw.apply(this, args);
    };
    return extension;
  };
  for (const kind of Object.keys(state.alive)) {
    wrap(`create${kind}`, () => state.alive[kind]++);
    wrap(`delete${kind}`, ([object]) => object && state.alive[kind]--);
  }

  // Only frames that draw count. Callbacks of the same frame receive the same time.
  const requestFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    requestFrame((time) => {
      calls = 0;
      triangles = 0;
      callback(time);
      if (calls === 0) return;
      if (samples.draws.at(-1) !== time) samples.draws.push(time);
      if (state.last.time !== time) {
        state.last = { time, calls: 0, triangles: 0 };
        state.frames.push(state.last);
      }
      state.last.calls += calls;
      state.last.triangles += triangles;
    });

  const listen = (type, listener) => addEventListener(type, listener, true);
  listen('wheel', () => samples.wheels.push(performance.now()));
  listen('pointermove', ({ target, timeStamp }) => {
    if (!(target instanceof HTMLCanvasElement)) return;
    samples.moves.push(timeStamp);
    movedAt = timeStamp;
  });
  new MutationObserver(() => {
    if (!movedAt || !state.hoverTarget) return;
    const code = document.querySelector('[role=tooltip] strong')?.textContent;
    if (code !== state.hoverTarget) return;
    samples.hovers.push(performance.now() - movedAt);
    movedAt = 0;
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** Nearest rank, so the p95 of fewer than 20 values is the largest one. */
const rank = (values, share) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)];
};
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const perSecond = (intervals) => 1000 / mean(intervals);
const round = (value) => Math.round(value * 10) / 10;

function intervals(times, name) {
  if (times.length < 3) throw new Error(`Missing samples: only ${times.length} ${name}`);
  return times.slice(1).map((time, i) => time - times[i]);
}

/** Takes the handle of a canvas. A lost context has no renderer and is rejected as well. */
async function hardwareRenderer(canvas) {
  const renderer = await canvas.evaluate((element) => {
    const gl = element.getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
  });
  if (!renderer || SOFTWARE.test(renderer))
    throw new Error(`No graphics hardware: ${renderer ?? 'WebGL 2 is not available'}`);
  return renderer;
}

/** Finds what the runs will visit using the same read-only session as the browser. */
async function prepare(context, page) {
  // Errors of page.request would contain the session cookie.
  const get = (path) =>
    page.evaluate(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
      return response.json();
    }, `/api/v1${path}`);

  const plants = await get('/plants');
  const plant = verifyBrowserBenchmark(plants, environment.BENCH_FIXTURE, environment.BENCH_PLANT);
  const api = `/plants/${plant.id}`;
  const roots = await get(`${api}/assemblies`);
  const fixture = environment.BENCH_FIXTURE;
  const route =
    fixture === 'stress' || fixture === 'stress-million'
      ? stressRoute(fixture, roots)
      : await facilityRoute(get, api, plant, roots);
  const storageState = await context.storageState();
  await page.close();
  // The combined viewer publishes both inventories under the station's identity.
  const combined = fixture === 'demo' && plant.code !== 'KDH-001';
  const owner = combined ? plants.find((p) => p.code === 'MNP-001') : plant;
  const publication = {
    plantId: owner.id,
    revision: owner.sceneRevision,
    cityRevision: combined ? plants.find((p) => p.code === 'HBC-001').sceneRevision : null,
  };
  return { storageState, plant, route, publication };
}

async function facilityRoute(get, api, plant, roots) {
  // Use directly addressable bolts for the large scenes.
  const targets = {
    'HBC-001': { system: 'D09', bolt: 'D09-SUB-MOUNT-4-BOLT' },
    'MNP-001': { system: 'UNIT-01', bolt: 'CW-701-P1-DISCHARGE-CHECK-OUT-B2' },
  };
  const target = targets[plant.code];
  const system = target?.system ?? 'SYS-300';
  const root = roots.find(({ code }) => code === system) ?? roots[0];
  const children = root ? await get(`${api}/assemblies?parentId=${root.id}`) : [];
  if (children.length === 0) throw new Error(`${plant.code} has no assemblies to visit`);
  const bolt = target
    ? await get(`${api}/parts/${seedUuid('instance', target.bolt, plant.code)}`)
    : await findBolt(get, api);
  return children.map((child) => ({ root, child, bolt }));
}

async function findBolt(get, api) {
  const { rootChunks, sceneRevision } = await get(`${api}/scene`);
  const queue = [...rootChunks];
  for (const { id } of queue) {
    const chunk = await get(`${api}/scene/chunks/${id}?revision=${sceneRevision}`);
    const bolt = chunk.instances.find(
      ({ definitionId }) => chunk.definitions[definitionId]?.code === BOLT_DEFINITION,
    );
    if (bolt) return bolt;
    queue.push(...chunk.children);
  }
  throw new Error(`The facility has no bolt ${BOLT_DEFINITION}`);
}

/** Counts API requests, and how many scene requests were open at the same time. */
async function watchRequests(page, cdp) {
  let count = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) count++;
  });
  // Times of the browser's network process. Events arrive in a different order in this process.
  const scene = new Map();
  cdp.on('Network.requestWillBeSent', ({ requestId, request, timestamp }) => {
    if (isSceneRequest(request.url)) scene.set(requestId, { start: timestamp });
  });
  const finished = ({ requestId, timestamp }) => {
    const request = scene.get(requestId);
    if (request) request.end = timestamp;
  };
  cdp.on('Network.loadingFinished', finished);
  cdp.on('Network.loadingFailed', (event) => {
    finished(event);
    const request = scene.get(event.requestId);
    if (request) request.cancelled = event.canceled === true;
  });
  await cdp.send('Network.enable');
  return {
    count: () => count,
    /**
     * The viewer replaces a cancelled request at once, but the browser needs a moment to close it,
     * so with cancelled ones the number can briefly exceed the viewer's limit.
     * Not finite without any scene request, which the check of the metrics rejects.
     */
    mostSceneAtOnce: ({ withCancelled }) => {
      const all = [...scene.values()].filter(({ cancelled }) => withCancelled || !cancelled);
      // A long run can contain tens of thousands of requests. Sweep the
      // endpoints once, closing at the same timestamp before opening.
      const events = all.flatMap(({ start, end }) =>
        end === undefined
          ? [[start, 1]]
          : [
              [start, 1],
              [end, -1],
            ],
      );
      events.sort(([a, x], [b, y]) => a - b || x - y);
      let active = 0;
      let peak = -Infinity;
      for (const [, delta] of events) peak = Math.max(peak, (active += delta));
      return peak;
    },
  };
}

const take = (page) => page.evaluate(() => window.__benchmark.take());
const settled = (page) => page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/).waitFor();
const viewCanvas = (page) => page.locator('kw-scene-viewport canvas');
const tooltip = (page) => page.getByRole('tooltip');

async function centreOf(canvas) {
  const { x, y, width, height } = await canvas.boundingBox();
  return { x: x + width / 2, y: y + height / 2, height };
}

const waitFrames = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  });

async function orbit(page) {
  const { x, y } = await centreOf(viewCanvas(page));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await take(page);
  const end = performance.now() + settings.orbitSeconds * 1000;
  for (let i = 0; performance.now() < end; i++) {
    await page.mouse.move(x + 300 * Math.sin(i / 60), y + 40 * Math.sin(i / 37));
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  const { draws, moves } = await take(page);
  intervals(moves, 'pointer movements while orbiting');
  return { moves: moves.length, frames: intervals(draws, 'drawn frames while orbiting') };
}

/** Selects the assembly in the tree, which moves the camera there, and zooms in. */
async function zoomInto(page, root, child) {
  const row = ({ id }) => page.locator(`kw-assembly-tree [data-id="${id}"]`);
  if (!(await row(child).isVisible())) await row(root).locator('.toggle').click();
  await row(child).click();
  await page.waitForTimeout(800);
  const canvas = viewCanvas(page);
  const { x, y } = await centreOf(canvas);
  await page.mouse.move(x, y);
  await take(page);
  // One event per frame, like a touchpad. Playwright's own wheel events arrive only 30 times
  // per second, which would limit the measured frame rate.
  await canvas.evaluate(
    async (element, { clientX, clientY, count, deltaY }) => {
      for (let i = 0; i < count; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        element.dispatchEvent(
          new WheelEvent('wheel', {
            view: window,
            bubbles: true,
            cancelable: true,
            deltaY,
            clientX,
            clientY,
          }),
        );
      }
    },
    { clientX: x, clientY: y, count: WHEEL_EVENTS, deltaY: WHEEL_DELTA },
  );
  const { draws, wheels } = await take(page);
  if (wheels.length !== WHEEL_EVENTS)
    throw new Error(`Missing samples: ${wheels.length} of ${WHEEL_EVENTS} wheel events`);
  await page.waitForTimeout(500);
  await settled(page);
  return {
    wheelsPerSecond: perSecond(intervals(wheels, 'wheel events')),
    frames: intervals(draws, 'drawn frames while zooming'),
    closeView: await page.evaluate(() => window.__benchmark.last),
  };
}

/** Opens the bolt as a link to it would, but without loading the page again. */
async function openBolt(page, bolt) {
  await page.evaluate((id) => {
    history.pushState({}, '', `${location.pathname}?part=${id}`);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }, bolt.id);
  await page
    .getByRole('complementary', { name: 'Selected part' })
    .getByText(bolt.instanceCode, { exact: true })
    .waitFor();
  await settled(page);
  await page.waitForTimeout(1000);
}

/** Other parts can cover the centre of the bolt, so this looks around it. */
async function findHoverPoint(page, { instanceCode }) {
  const { x, y, height } = await centreOf(viewCanvas(page));
  const offsets = [0, -0.12, 0.12, -0.24, 0.24, -0.36, 0.36].map((share) => share * height);
  for (const dx of offsets) {
    for (const dy of offsets) {
      await page.mouse.move(x + dx, y + dy);
      await waitFrames(page);
      const codes = await tooltip(page).locator('strong').allTextContents();
      if (codes.includes(instanceCode)) return [x + dx, y + dy];
    }
  }
  throw new Error(`Missing samples: no visible point of ${instanceCode} to hover over`);
}

async function hoverBolt(page, bolt, requests) {
  const point = await findHoverPoint(page, bolt);
  const leave = async () => {
    await page.mouse.move(...AWAY);
    await tooltip(page).waitFor({ state: 'hidden' });
  };
  const setTarget = (code) =>
    page.evaluate((value) => {
      window.__benchmark.hoverTarget = value;
    }, code);
  await leave();
  await setTarget(bolt.instanceCode);
  await take(page);
  const before = requests.count();
  for (let i = 0; i < HOVERS; i++) {
    await page.mouse.move(...point);
    await tooltip(page).getByText(bolt.instanceCode, { exact: true }).waitFor();
    await leave();
  }
  await waitFrames(page);
  await page.waitForTimeout(100); // For requests that start late.
  const { hovers } = await take(page);
  await setTarget(null);
  if (hovers.length !== HOVERS)
    throw new Error(`Missing samples: ${hovers.length} of ${HOVERS} hovers`);
  return { latencies: hovers, requests: requests.count() - before };
}

async function showOverview(page) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Overview' }).click();
  await page.waitForTimeout(900);
  await settled(page);
}

async function readMemory(page, cdp, publication) {
  const diagnostics = page.getByRole('button', { name: 'Diagnostics' });
  await diagnostics.click();
  const rows = page.locator('kw-render-diagnostics dl > div');
  await rows.filter({ hasText: 'Graphics memory' }).waitFor();
  // All rows at once, because the panel refreshes twice per second.
  const texts = Object.fromEntries(
    await rows.evaluateAll((elements) =>
      elements.map((row) => [
        row.querySelector('dt')?.textContent.trim(),
        row.querySelector('dd')?.textContent,
      ]),
    ),
  );
  await diagnostics.click();
  const read = (label) => {
    const value = Number(texts[label]?.match(/\d[\d,]*/)?.[0].replaceAll(',', ''));
    if (!Number.isFinite(value)) throw new Error(`Missing samples: ${label}`);
    return value;
  };
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
  const parts = read('Parts in memory');
  const chunks = read('Chunks in memory');
  return {
    parts,
    chunks,
    ...(settings.repeats === 100
      ? { residentSha256: await residentDigest(cdp, parts, chunks, publication) }
      : {}),
    heapMiB: usedSize / 2 ** 20,
    // Array buffers and external strings, which the heap size excludes. Null in older browsers.
    backingStorageMiB: Number.isFinite(backingStorageSize) ? backingStorageSize / 2 ** 20 : null,
    gpuMiB: read('Graphics memory'),
    alive: await page.evaluate(() => window.__benchmark.alive),
  };
}

/** One run in a new browser context, so without anything cached. */
async function measure(browser, { storageState, plant, route, publication }) {
  const context = await browser.newContext({ baseURL, storageState, viewport: VIEWPORT });
  await context.addInitScript(observe);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const requests = await watchRequests(page, cdp);

  await page.goto('/plants');
  const link = page.getByRole('listitem').filter({ hasText: plant.code }).getByRole('link');
  await link.waitFor();
  const start = performance.now();
  await link.click();
  if (plant.code === 'HBC-001') {
    await page
      .getByRole('group', { name: 'Assembly site' })
      .getByRole('button', { name: 'Harbor City' })
      .click();
  }
  await settled(page);
  const overviewMs = performance.now() - start;
  await hardwareRenderer(viewCanvas(page));
  await page.waitForTimeout(500);

  const orbitFrames = [];
  const zoomFrames = [];
  const latencies = [];
  const closeViews = [];
  const calls = [];
  const triangles = [];
  const cycles = [];
  let hoverRequests = 0;
  for (let i = 0; i < settings.repeats; i++) {
    const { root, child, bolt } = route[i % route.length];
    const orbited = await orbit(page);
    const zoomed = await zoomInto(page, root, child);
    // The orbit ends at a variable angle, which can hide the bolt behind its flange.
    if (plant.code !== 'KDH-001' || environment.BENCH_FIXTURE.startsWith('stress'))
      await showOverview(page);
    await openBolt(page, bolt);
    const hovered = await hoverBolt(page, bolt, requests);
    await showOverview(page);
    orbitFrames.push(...orbited.frames);
    zoomFrames.push(...zoomed.frames);
    latencies.push(...hovered.latencies);
    closeViews.push(zoomed.closeView);
    hoverRequests += hovered.requests;
    // Drain the samples before collecting garbage. Keeping every frame in the
    // page would make the benchmark itself look like a growing viewer heap.
    const frames = await page.evaluate(() => window.__benchmark.frames.splice(0));
    for (const frame of frames) {
      calls.push(frame.calls);
      triangles.push(frame.triangles);
    }
    cycles.push({
      drawnFrames: frames.length,
      bolt: bolt.instanceCode,
      orbitMoves: orbited.moves,
      orbitFrames: orbited.frames.length,
      wheelsPerSecond: zoomed.wheelsPerSecond,
      zoomFrames: zoomed.frames.length,
      hovers: hovered.latencies.length,
      ...(await readMemory(page, cdp, publication)),
    });
  }
  // Again, because the browser can replace a graphics process that failed.
  await hardwareRenderer(viewCanvas(page));
  await context.close();

  const metrics = {
    'Overview, ms': overviewMs,
    'Orbit, frames per second': perSecond(orbitFrames),
    'Orbit, frame time p95, ms': rank(orbitFrames, 0.95),
    'Zoom, frames per second': perSecond(zoomFrames),
    'Zoom, frame time p95, ms': rank(zoomFrames, 0.95),
    'Hover latency p95, ms': rank(latencies, 0.95),
    'Requests while hovering': hoverRequests,
    'Scene requests at once': requests.mostSceneAtOnce({ withCancelled: true }),
    'Scene requests at once, completed only': requests.mostSceneAtOnce({ withCancelled: false }),
    'Draw calls, close view': Math.max(...closeViews.map(({ calls }) => calls)),
    'Triangles, close view': Math.max(...closeViews.map(({ triangles }) => triangles)),
    'Draw calls, p95 with shadows': rank(calls, 0.95),
    'Triangles, p95 with shadows': rank(triangles, 0.95),
    'Draw calls, single frame with shadows': rank(calls, 1),
    'Triangles, single frame with shadows': rank(triangles, 1),
    'Graphics memory estimate, MiB': Math.max(...cycles.map(({ gpuMiB }) => gpuMiB)),
  };
  const missing = Object.keys(metrics).filter((name) => !Number.isFinite(metrics[name]));
  if (missing.length > 0) throw new Error(`Missing samples: ${missing.join('; ')}`);
  return { metrics, cycles };
}

function summarize(results) {
  return Object.fromEntries(
    Object.keys(results[0].metrics).map((name) => {
      const values = results.map(({ metrics }) => metrics[name]);
      return [name, { median: rank(values, 0.5), p95: rank(values, 0.95) }];
    }),
  );
}

function print({ facility, renderer, browser, summary, results, peers }) {
  console.log(`${facility} on ${renderer}, Chromium ${browser}`);
  if (peers)
    console.log(
      `${peers.sessions} peers completed ${peers.visits} visits, detail p95 ${peers.detailMs.p95} ms`,
    );
  console.table(
    Object.fromEntries(
      Object.entries(summary).map(([name, { median, p95 }]) => [
        name,
        { median: round(median), p95: round(p95) },
      ]),
    ),
  );
  console.log('Samples and memory of each cycle, first run:');
  console.table(
    results[0].cycles.map(({ alive, wheelsPerSecond, heapMiB, backingStorageMiB, ...cycle }) => ({
      ...cycle,
      wheelsPerSecond: round(wheelsPerSecond),
      heapMiB: round(heapMiB),
      backingStorageMiB: backingStorageMiB === null ? null : round(backingStorageMiB),
      ...alive,
    })),
  );
}

async function benchmark(browser) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Password').waitFor();
  const renderer = await hardwareRenderer(
    await page.evaluateHandle(() => document.createElement('canvas')),
  );
  await authenticate(context.request, { username, password });
  try {
    const session = await prepare(context, page);
    const options = {
      count: settings.peers,
      baseURL,
      username,
      password,
      fixture: environment.BENCH_FIXTURE,
      plant: session.plant,
    };
    const measured = await withPeers(options, async () => {
      const results = [];
      for (let run = 1; run <= settings.runs; run++) {
        results.push(await measure(browser, session));
        console.log(`Run ${run} of ${settings.runs} finished`);
      }
      return results;
    });
    return { session, renderer, ...measured };
  } finally {
    await authenticate(context.request);
    await context.close();
  }
}

const load = loadavg()[0]; // Before the benchmark adds its own.
const browser = await launchHardwareBrowser(environment);
try {
  const { session, renderer, results, peers } = await benchmark(browser);
  const report = {
    date: new Date().toISOString(),
    renderer,
    browser: browser.version(),
    facility: session.plant.code,
    fixture: environment.BENCH_FIXTURE,
    partCount: session.plant.partCount,
    revision: session.plant.sceneRevision,
    // Keep the original single-bolt field on routes which inspect just one bolt.
    ...(session.route.every(({ bolt }) => bolt.id === session.route[0].bolt.id)
      ? { bolt: session.route[0].bolt.instanceCode }
      : {}),
    viewport: VIEWPORT,
    load,
    settings,
    peers,
    summary: summarize(results),
    results,
  };
  if (process.argv[2]) writeFileSync(process.argv[2], `${JSON.stringify(report, null, 2)}\n`);
  print(report);
} finally {
  await browser.close();
}
