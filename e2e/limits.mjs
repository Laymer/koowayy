// Shows how far each action of the viewer is from the lowest time that is possible here.
// Usage: BENCH_FIXTURE=demo BENCH_PLANT=MNP-001 E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... node limits.mjs
// See frontend/docs/performance.md for the meaning of the results.
import { launchHardwareBrowser } from './support/hardware-browser.mjs';
import { verifyBrowserBenchmark } from '../scripts/fixture.mjs';
import { readOrigin } from './support/origin.mjs';

const { E2E_PASSWORD: password, ...environment } = process.env;
if (!password) throw new Error('Set E2E_PASSWORD');
const baseURL = readOrigin(environment);
const username = environment.E2E_USERNAME ?? 'viewer';
const viewport = { width: 1920, height: 1080 };
const NO_FRAME_LIMIT = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
const OPENINGS = 9;
const HOVERS = 80;
/** Time for the list of facilities to prepare the 3D view, as while somebody reads it. */
const READING_MS = 700;
const GOAL = 100;

const median = (values) => {
  if (values.length < 5) throw new Error(`Only ${values.length} samples`);
  return [...values].sort((a, b) => a - b)[values.length >> 1];
};
/**
 * Runs in the page before the application. Measures the page's own work and the graphics time of every
 * frame, and when the graphics card has finished the first picture with the complete overview.
 */
function observe() {
  const state = { on: false, times: [], cpu: [], gpu: [], pending: [], shaders: [] };
  window.__limits = state;
  state.start = () =>
    Object.assign(state, { since: performance.now(), ready: false, opened: null });
  state.start();
  state.since = 0; // The first opening starts with the request for the page.

  const prototype = WebGL2RenderingContext.prototype;
  let context = null;
  for (const name of ['drawElements', 'drawElementsInstanced']) {
    const original = prototype[name];
    prototype[name] = function (...args) {
      if (this.canvas.isConnected) context = this;
      return original.apply(this, args);
    };
  }
  const shaderSource = prototype.shaderSource;
  prototype.shaderSource = function (shader, source) {
    state.shaders.push(source);
    shaderSource.call(this, shader, source);
  };
  /** Without waiting for the next frame, which would hide shorter times. */
  const whenFinished = (gl, callback) => {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const check = () => {
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) callback();
      else setTimeout(check, 0);
    };
    check();
  };
  let latest = null;
  const finish = () => {
    if (!state.ready || state.opened !== null || !latest) return;
    const { since } = state;
    state.opened = -1;
    whenFinished(latest, () => (state.opened = performance.now() - since));
  };

  const requestFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    requestFrame((time) => {
      const gl = latest;
      const timer = state.on && gl?.getExtension('EXT_disjoint_timer_query_webgl2');
      const query = timer && state.pending.length < 8 ? gl.createQuery() : null;
      if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      context = null;
      const start = performance.now();
      callback(time);
      const end = performance.now();
      if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
      if (!context) return;
      latest = context;
      finish();
      if (!state.on) return;
      state.times.push(end);
      state.cpu.push(end - start);
      if (query) state.pending.push(query);
      state.pending = state.pending.filter((pending) => {
        if (!gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) return true;
        state.gpu.push(gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(pending);
        return false;
      });
    });
  new MutationObserver(() => {
    const status = document.querySelector('kw-scene-viewport .status')?.textContent ?? '';
    if (state.ready || !/parts shown/.test(status) || /Loading/.test(status)) return;
    state.ready = true;
    // The complete picture may have been drawn before the text changed.
    requestFrame(() => requestFrame(finish));
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** Turns the view inside the page, because Playwright's own input is too slow for this. */
function orbit(page, duration) {
  return page.evaluate(async (ms) => {
    const state = window.__limits;
    const canvas = document.querySelector('kw-scene-viewport canvas');
    canvas.setPointerCapture = canvas.releasePointerCapture = () => undefined;
    const { x, y, width, height } = canvas.getBoundingClientRect();
    let at = x + width / 2;
    const send = (type, buttons) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          buttons,
          clientX: at,
          clientY: y + height / 2,
        }),
      );
    Object.assign(state, { times: [], cpu: [], gpu: [], on: true });
    send('pointerdown', 1);
    const end = performance.now() + ms;
    await new Promise((resolve) => {
      const step = () => {
        at += 1;
        send('pointermove', 1);
        if (performance.now() < end) setTimeout(step, 0);
        else resolve();
      };
      step();
    });
    send('pointerup', 0);
    state.on = false;
    const { times, cpu, gpu } = state;
    return { fps: ((times.length - 1) * 1000) / (times.at(-1) - times[0]), cpu, gpu };
  }, duration);
}

/** Frame rate of a page that only clears a canvas of about the same size. */
async function emptyFrameRate(context) {
  const page = await context.newPage();
  const rate = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1650;
    canvas.height = 990;
    document.body.append(canvas);
    const gl = canvas.getContext('webgl2');
    const times = [];
    const end = performance.now() + 2000;
    await new Promise((resolve) => {
      const frame = () => {
        gl.clearColor(Math.random(), 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        times.push(performance.now());
        if (performance.now() < end) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
    return ((times.length - 1) * 1000) / (times.at(-1) - times[0]);
  });
  await page.close();
  return rate;
}

async function hoverLatency(page) {
  const box = await page.locator('kw-scene-viewport canvas').boundingBox();
  await page.evaluate(() => {
    window.__hovers = [];
    let movedAt = 0;
    document.addEventListener('pointermove', ({ timeStamp }) => (movedAt = timeStamp), true);
    new MutationObserver(() => {
      if (movedAt) window.__hovers.push(performance.now() - movedAt);
      movedAt = 0;
    }).observe(document.querySelector('kw-scene-viewport'), {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  for (let i = 0; i < HOVERS; i++) {
    const column = ((i * 37) % HOVERS) / HOVERS;
    const row = ((i * 53) % HOVERS) / HOVERS;
    await page.mouse.move(
      box.x + box.width * (0.3 + 0.4 * column),
      box.y + box.height * (0.45 + 0.25 * row),
    );
    await page.waitForTimeout(25);
  }
  return median(await page.evaluate(() => window.__hovers));
}

/** Median time of repeated requests, one after another on an open connection. */
function requestTime(page, url) {
  return page.evaluate(async (address) => {
    const times = [];
    for (let i = 0; i < 61; i++) {
      const start = performance.now();
      const response = await fetch(address, { cache: 'no-store' });
      await response.arrayBuffer();
      if (!response.ok) throw new Error(`Status ${response.status}`);
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[30];
  }, url);
}

async function signIn(browser) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/login');
  try {
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill(password);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/plants');
  } catch {
    throw new Error('Could not sign in with E2E_USERNAME and E2E_PASSWORD');
  }
  const plants = await (await page.request.get('/api/v1/plants')).json();
  const plant = verifyBrowserBenchmark(plants, environment.BENCH_FIXTURE, environment.BENCH_PLANT);
  const storageState = await context.storageState();
  await context.close();
  return { plant, storageState };
}

async function newPage(browser, { storageState }) {
  const context = await browser.newContext({ baseURL, viewport, storageState });
  await context.addInitScript(observe);
  return { context, page: await context.newPage() };
}

/** Time until the complete overview is displayed. */
async function opened(page) {
  await page.waitForFunction(() => window.__limits.opened > 0);
  return page.evaluate(() => window.__limits.opened);
}

/** Opens the facility by its address, from the list, and again after another page. */
async function openings(browser, session) {
  const path = `/plants/${session.plant.id}`;
  const direct = await newPage(browser, session);
  await direct.page.goto(path);
  const byAddress = await opened(direct.page);
  const shaders = await direct.page.evaluate(() => window.__limits.shaders.slice(0, 4));
  await direct.context.close();

  const { context, page } = await newPage(browser, session);
  await page.goto('/plants');
  const link = page.locator(`a[href="${path}"]`);
  await link.waitFor();
  await page.waitForTimeout(READING_MS);
  await link.evaluate((element) => {
    window.__limits.start();
    element.click();
  });
  const fromList = await opened(page);
  await page.getByRole('link', { name: 'Catalogue' }).click();
  await page.waitForURL('**/catalogue*');
  await page.waitForTimeout(READING_MS);
  await page.evaluate(() => {
    window.__limits.start();
    history.back();
  });
  const again = await opened(page);
  await context.close();
  return { byAddress, fromList, again, shaders };
}

/** Creates a 3D context with the same shaders in an empty page and draws one triangle with each. */
async function bareOpening(browser, shaders) {
  const page = await browser.newPage({ viewport });
  const time = await page.evaluate(async (sources) => {
    const start = performance.now();
    const canvas = document.createElement('canvas');
    canvas.width = 1648;
    canvas.height = 965;
    document.body.append(canvas);
    const gl = canvas.getContext('webgl2', { antialias: true });
    const programs = [0, 2].map((first) => {
      const program = gl.createProgram();
      for (const [i, type] of [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].entries()) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, sources[first + i]);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      return program;
    });
    for (const program of programs) {
      gl.useProgram(program);
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      let unit = 0;
      for (let i = 0; i < count; i++) {
        const { name, type } = gl.getActiveUniform(program, i);
        const isTexture = [gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW].includes(type);
        if (isTexture) gl.uniform1i(gl.getUniformLocation(program, name), unit++);
      }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, 1);
    }
    if (gl.getError() !== gl.NO_ERROR) throw new Error('The triangles were not drawn');
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return performance.now() - start;
  }, shaders);
  await page.close();
  return time;
}

const measured = {};
let session;

const browser = await launchHardwareBrowser(environment);
try {
  session = await signIn(browser);
  const samples = [];
  for (let i = 0; i <= OPENINGS; i++) {
    const sample = await openings(browser, session);
    const bare = await bareOpening(browser, sample.shaders);
    // The first one warms up the browser and the server.
    if (i > 0) samples.push({ ...sample, bare });
  }
  for (const name of ['byAddress', 'fromList', 'again', 'bare']) {
    measured[name] = median(samples.map((sample) => sample[name]));
  }

  const { context, page } = await newPage(browser, session);
  await page.goto(`/plants/${session.plant.id}`);
  await opened(page);
  measured.displayRate = await emptyFrameRate(context);
  await page.bringToFront();
  measured.orbit = await orbit(page, 3000);
  measured.hover = await hoverLatency(page);
  const scene = `/api/v1/plants/${session.plant.id}/scene`;
  const manifest = await (await page.request.get(scene)).json();
  const [chunk] = [...manifest.rootChunks].sort((a, b) => b.instanceCount - a.instanceCount);
  measured.chunk = await requestTime(
    page,
    `${scene}/chunks/${chunk.id}?revision=${manifest.sceneRevision}`,
  );
  measured.smallest = await requestTime(page, '/favicon.svg');
} finally {
  await browser.close();
}

const unlimited = await launchHardwareBrowser(environment, NO_FRAME_LIMIT);
try {
  const { context, page } = await newPage(unlimited, session);
  await page.goto(`/plants/${session.plant.id}`);
  await opened(page);
  measured.unlimited = await orbit(page, 3000);
  measured.emptyRate = await emptyFrameRate(context);
} finally {
  await unlimited.close();
}

const ms = (value) => `${value.toFixed(value < 1 ? 3 : 1)} ms`;
const row = (now, floor, limit) => ({
  now: ms(now),
  [`needed for ${GOAL}x`]: ms(now / GOAL),
  'lowest possible': ms(floor),
  'most possible': `${Math.max(1, now / floor).toFixed(1)}x`,
  'limited by': limit,
});
const frame = 1000 / measured.orbit.fps;
// Input arrives at any time between two frames, so the average wait is half a frame.
const nextFrame = [500 / measured.displayRate, 'wait for the next frame'];
console.log(`${session.plant.code}, ${session.plant.partCount} parts`);
console.table({
  'Frame while turning': row(frame, 1000 / measured.displayRate, 'refresh rate of the display'),
  'Frame without display limit': row(
    1000 / measured.unlimited.fps,
    1000 / measured.emptyRate,
    'browser, for an empty picture',
  ),
  'Pointing until the tooltip': row(measured.hover, ...nextFrame),
  'Open from the list': row(measured.fromList, ...nextFrame),
  'Open again': row(measured.again, ...nextFrame),
  'Open by address': row(
    measured.byAddress,
    measured.smallest + measured.bare,
    'one request, 3D context and shaders',
  ),
  'Largest scene request': row(measured.chunk, measured.smallest, 'smallest possible request'),
});
console.log(
  `Of a frame, the page works ${ms(median(measured.orbit.cpu))} and the graphics card ` +
    `${measured.orbit.gpu.length < 5 ? 'an unknown time' : ms(median(measured.orbit.gpu))}. ` +
    `Without display limit: ${Math.round(measured.unlimited.fps)} frames per second, ` +
    `${Math.round(measured.emptyRate)} for an empty picture.`,
);
