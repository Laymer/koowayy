// node e2e/check-performance.mjs [--diagnostic] <station|stress|stress-million> report.json [...]
// Check one browser, renderer, revision and peer count at a time. A budget miss exits 1.
// Diagnostics permit shorter or legacy samples and never grant acceptance. Invalid input exits 2.
// The browser reports checkpoint memory and peer detail timings. Payload sizes need API evidence.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seedUuid, stressRoute } from '../scripts/fixture.mjs';

const sizes = new Map([
  ['station', 10937],
  ['stress', 100000],
  ['stress-million', 1000000],
]);
const webgl = ['Buffer', 'Texture', 'Program', 'VertexArray', 'Framebuffer'];
const fields = [
  'drawnFrames',
  'bolt',
  'orbitMoves',
  'orbitFrames',
  'wheelsPerSecond',
  'zoomFrames',
  'hovers',
  'parts',
  'chunks',
  'heapMiB',
  'backingStorageMiB',
  'gpuMiB',
  'alive',
];
const positive = (n) => Number.isFinite(n) && n > 0;
const integer = (n, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
const rank = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];

function limits(fps) {
  return {
    'Overview, ms': 3000,
    'Orbit, frames per second': fps,
    'Zoom, frames per second': fps,
    'Orbit, frame time p95, ms': 33,
    'Zoom, frame time p95, ms': 33,
    'Hover latency p95, ms': 50,
    'Requests while hovering': 0,
    'Scene requests at once': 4,
    'Scene requests at once, completed only': 4,
    'Draw calls, p95 with shadows': 500,
    'Triangles, p95 with shadows': 2_000_000,
    'Draw calls, single frame with shadows': 1031,
    'Triangles, single frame with shadows': 2_637_192,
    'Graphics memory estimate, MiB': 512,
  };
}

function summarize(results, keys) {
  return Object.fromEntries(
    keys.map((key) => {
      const values = results.map(({ metrics }) => metrics[key]).sort((a, b) => a - b);
      return [key, { median: rank(values, 0.5), p95: rank(values, 0.95) }];
    }),
  );
}

// Use the browser's actual route so a repeated bolt cannot imitate ten distant destinations.
function destinations(fixture) {
  if (fixture === 'station') return ['HDR-102-B1-J-B5'];
  const million = fixture === 'stress-million';
  const roots = Array.from({ length: million ? 100 : 10 }, (_, i) => {
    const code = (million ? 'TILE-' : 'ROW-') + String(i + 1).padStart(3, '0');
    return { code, id: seedUuid('assembly', code), descendantPartCount: 10000 };
  });
  return stressRoute(fixture, roots).map(({ bolt }) => bolt.instanceCode);
}

function checkCycle(cycle, bolt) {
  assert(cycle.bolt === bolt && cycle.hovers === 10, 'Missing hovers or wrong bolt');
  assert(
    integer(cycle.orbitMoves, 3) &&
      integer(cycle.orbitFrames, 2) &&
      integer(cycle.zoomFrames, 2) &&
      positive(cycle.wheelsPerSecond) &&
      integer(cycle.drawnFrames, cycle.orbitFrames + cycle.zoomFrames),
    'Invalid frame samples',
  );
  assert(
    integer(cycle.parts) &&
      integer(cycle.chunks) &&
      positive(cycle.gpuMiB) &&
      positive(cycle.heapMiB) &&
      (cycle.backingStorageMiB === null ||
        (Number.isFinite(cycle.backingStorageMiB) && cycle.backingStorageMiB >= 0)),
    'Missing memory samples',
  );
  for (const key of webgl) assert(integer(cycle.alive?.[key], 0), 'Invalid WebGL counts');
}

function checkPeers({ peers, settings }) {
  if (settings.peers === 0 || settings.peers === undefined) {
    assert(peers === undefined, 'Unexpected peer data');
    return;
  }
  assert(
    settings.peers === 19 &&
      peers?.sessions === 19 &&
      peers.thinkMs === 1000 &&
      integer(peers.elapsedMs, settings.runs * settings.repeats * settings.orbitSeconds * 1000),
    'Invalid peer workload',
  );
  const counts = peers.visitsByPeer;
  assert(
    Array.isArray(counts) &&
      counts.length === 19 &&
      counts.every((n) => integer(n)) &&
      counts.reduce((a, b) => a + b) === peers.visits &&
      peers.requests === peers.visits * 5,
    'Missing peer visits',
  );
  for (const stats of [peers.visitMs, peers.detailMs]) {
    assert(
      stats &&
        [stats.mean, stats.median, stats.p95, stats.max].every(positive) &&
        stats.median <= stats.p95 &&
        stats.p95 <= stats.max &&
        stats.mean <= stats.max,
      'Invalid peer timings',
    );
  }
  assert(peers.detailMs.p95 <= peers.visitMs.p95, 'Inconsistent detail time');
}

function checkRun({ metrics, cycles }, settings, route, budgets, keys) {
  assert(Array.isArray(cycles) && cycles.length === settings.repeats, 'Missing cycles');
  cycles.forEach((cycle, i) => checkCycle(cycle, route[i % route.length]));
  for (const key of keys) {
    const value = metrics?.[key];
    const timing = key.endsWith('ms') || key.endsWith('second') || key.endsWith('MiB');
    assert(
      timing ? positive(value) : integer(value, key === 'Requests while hovering' ? 0 : 1),
      'Invalid sample for ' + key,
    );
  }
  // The benchmark reports intervals between draws. Allow 200 ms per cycle for
  // the partial intervals before the first draw and after the last one.
  const intervals = cycles.reduce((sum, cycle) => sum + cycle.orbitFrames, 0);
  const observedSeconds = intervals / metrics['Orbit, frames per second'];
  assert(
    observedSeconds >= cycles.length * (settings.orbitSeconds - 0.2),
    'Orbit samples too short for reported duration',
  );
  for (const kind of ['Draw calls', 'Triangles']) {
    assert(
      metrics[kind + ', single frame with shadows'] >=
        Math.max(metrics[kind + ', p95 with shadows'], metrics[kind + ', close view']),
      'Inconsistent frame peak',
    );
  }
  assert(
    metrics['Scene requests at once'] >= metrics['Scene requests at once, completed only'],
    'Inconsistent request peak',
  );
  assert(
    metrics['Graphics memory estimate, MiB'] === Math.max(...cycles.map((c) => c.gpuMiB)),
    'Inconsistent graphics estimate',
  );
  const violations = Object.keys(budgets).filter((key) =>
    key.endsWith('per second') ? metrics[key] < budgets[key] : metrics[key] > budgets[key],
  );
  const resident = Math.max(...cycles.map((c) => c.parts));
  const chunks = Math.max(...cycles.map((c) => c.chunks));
  if (resident > 25_000) violations.push('Resident parts');
  if (chunks > 512) violations.push('Resident chunks');
  return { resident, chunks, violations };
}

export function checkPerformance(fixture, reports, diagnostic = false) {
  assert(sizes.has(fixture) && reports.length, 'Supply one fixture and its reports');
  const route = destinations(fixture);
  const budgets = limits(fixture === 'station' ? 45 : 30);
  const keys = [...Object.keys(budgets), 'Draw calls, close view', 'Triangles, close view'];
  const dates = new Set();
  const contexts = new Set();
  const runs = [];
  const first = reports[0];
  for (const [index, report] of reports.entries()) {
    const { date, settings, viewport, renderer, browser, revision, results } = report;
    assert(
      typeof date === 'string' &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString() === date &&
        !dates.has(Date.parse(date)),
      'Invalid or duplicate report timestamp',
    );
    dates.add(Date.parse(date));
    assert(
      report.facility === 'KDH-001' &&
        report.partCount === sizes.get(fixture) &&
        (report.fixture === fixture || (fixture === 'station' && report.fixture === 'demo')) &&
        report.fixture === first.fixture &&
        integer(revision) &&
        revision === first.revision &&
        report.bolt === (fixture === 'station' ? route[0] : undefined),
      'Wrong facility or publication',
    );
    assert(
      typeof renderer === 'string' &&
        /nvidia|intel|amd|radeon|apple|adreno|mali/i.test(renderer) &&
        !/swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|\bwarp\b/i.test(renderer) &&
        renderer === first.renderer &&
        /^\d+(\.\d+){3}$/.test(browser) &&
        browser === first.browser &&
        viewport?.width === 1920 &&
        viewport.height === 1080 &&
        Number.isFinite(report.load) &&
        report.load >= 0,
      'Invalid or mismatched graphics hardware, browser or viewport',
    );
    assert(
      integer(settings?.runs, 1, 20) &&
        Array.isArray(results) &&
        results.length === settings.runs &&
        integer(settings.repeats, diagnostic ? 1 : 10, 100) &&
        integer(settings.orbitSeconds, diagnostic ? 1 : 15, 60),
      'Invalid run or cycle settings',
    );
    assert(
      (diagnostic || settings.peers !== undefined) &&
        settings.peers === first.settings.peers &&
        !(settings.peers === 19 && report.fixture === 'demo'),
      'Inconsistent or missing peer mode',
    );
    checkPeers(report);
    for (const [run, result] of results.entries()) {
      const { resident, chunks, violations } = checkRun(result, settings, route, budgets, keys);
      // Compare measured fields only. Renaming a file or adding metadata does not make a new run.
      const canonical = JSON.stringify(result, ['metrics', ...keys, 'cycles', ...fields, ...webgl]);
      assert(!contexts.has(canonical), 'Duplicate browser context');
      contexts.add(canonical);
      if (report.peers?.detailMs.p95 > 200) violations.push('Peer detail p95, ms');
      runs.push({
        report: index + 1,
        run: run + 1,
        resident,
        chunks,
        passed: !violations.length,
        violations,
      });
    }
    assert.deepEqual(
      report.summary,
      summarize(results, keys),
      'Report summary does not match runs',
    );
  }
  assert(diagnostic || runs.length >= 5, 'Need at least five independent browser contexts');
  const passed = runs.every((run) => run.passed);
  return {
    fixture,
    peers: first.settings.peers ?? 0,
    contexts: runs.length,
    diagnostic,
    accepted: !diagnostic && passed,
    runs,
    summary: summarize(
      reports.flatMap(({ results }) => results),
      keys,
    ),
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const diagnostic = args[0] === '--diagnostic';
  if (diagnostic) args.shift();
  const fixture = args.shift();
  try {
    const reports = args.map((file) => JSON.parse(readFileSync(file, 'utf8')));
    const outcome = checkPerformance(fixture, reports, diagnostic);
    console.log(JSON.stringify(outcome, null, 2));
    if (!diagnostic && !outcome.accepted) process.exitCode = 1;
  } catch (error) {
    console.error(
      error.code === 'ERR_ASSERTION' ? error.message : 'Unreadable or malformed benchmark report',
    );
    process.exitCode = 2;
  }
}
