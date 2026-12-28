import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkPerformance } from './check-performance.mjs';

// Use the checked-in JSON to exercise the exact field names and stress routes.
function reference(fixture) {
  const name = fixture === 'stress-million' ? 'million' : fixture;
  const url = new URL('../docs/evidence/p11-viewer/' + name + '-a9abe26.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function summary(report) {
  for (const key of Object.keys(report.summary)) {
    const values = report.results.map((r) => r.metrics[key]).sort((a, b) => a - b);
    const rank = (p) => values[Math.ceil(values.length * p) - 1];
    report.summary[key] = { median: rank(0.5), p95: rank(0.95) };
  }
}

// Synthetic test contexts at the limits, never written into the evidence directory.
function sample(fixture = 'station', runs = 5, offset = 0) {
  const report = reference(fixture);
  report.fixture = fixture;
  report.date = new Date(Date.UTC(2026, 11, 27, 14, offset)).toISOString();
  report.settings = { runs, repeats: 10, orbitSeconds: 15, peers: 0 };
  const fps = fixture === 'station' ? 45 : 30;
  report.results = Array.from({ length: runs }, (_, i) => {
    const result = structuredClone(report.results[0]);
    Object.assign(result.metrics, {
      'Overview, ms': 3000 - i - offset,
      'Orbit, frames per second': fps,
      'Zoom, frames per second': fps,
      'Orbit, frame time p95, ms': 33,
      'Zoom, frame time p95, ms': 33,
      'Hover latency p95, ms': 50,
      'Scene requests at once': 4,
      'Draw calls, p95 with shadows': 500,
      'Triangles, p95 with shadows': 2_000_000,
      'Draw calls, single frame with shadows': 1031,
      'Triangles, single frame with shadows': 2_637_192,
      'Graphics memory estimate, MiB': 512,
    });
    for (const c of result.cycles) {
      c.orbitFrames = 15 * fps;
      c.drawnFrames += c.orbitFrames;
      c.gpuMiB = 512;
    }
    if (fixture !== 'station') result.cycles[9].parts = 25_000;
    return result;
  });
  summary(report);
  return report;
}

function concurrent() {
  const report = sample('stress-million');
  report.settings.peers = 19;
  report.peers = {
    sessions: 19,
    thinkMs: 1000,
    elapsedMs: 1_000_000,
    visitsByPeer: Array(19).fill(800),
    visits: 15200,
    requests: 76000,
    visitMs: { mean: 250, median: 250, p95: 400, max: 900 },
    detailMs: { mean: 90, median: 85, p95: 200, max: 250 },
  };
  return report;
}

test('accepts inclusive budgets and combines independent contexts across reports', () => {
  for (const fixture of ['station', 'stress', 'stress-million']) {
    const reports = [sample(fixture, 1), sample(fixture, 4, 1)];
    const result = checkPerformance(fixture, reports);
    assert.equal(result.accepted, true);
    assert.equal(result.contexts, 5);
    assert.deepEqual(result.summary['Overview, ms'], { median: 2998, p95: 3000 });
  }
});

test('rejects short diagnostic orbits relabeled as full runs', () => {
  const reports = Array.from({ length: 5 }, (_, i) => {
    const report = reference('stress');
    report.date = new Date(Date.UTC(2026, 11, 27, 14, i)).toISOString();
    report.settings.peers = 0;
    report.settings.orbitSeconds = 15;
    report.results[0].metrics['Overview, ms'] += i;
    summary(report);
    return report;
  });
  assert.throws(() => checkPerformance('stress', reports), /Orbit samples too short/);
});

test('permits partial first and last draw intervals and checks each resident chunk peak', () => {
  const report = sample('stress');
  const { cycles } = report.results[2];
  for (const cycle of cycles) cycle.orbitFrames -= 6;
  cycles[4].chunks = 512;
  assert(checkPerformance('stress', [report]).accepted);
  cycles[4].chunks++;
  const result = checkPerformance('stress', [report]);
  assert(!result.accepted);
  assert.equal(result.runs[2].chunks, 513);
  assert.deepEqual(result.runs[2].violations, ['Resident chunks']);
  assert.equal(result.runs.filter((r) => !r.passed).length, 1);
  cycles[4].orbitFrames--;
  assert.throws(() => checkPerformance('stress', [report]), /Orbit samples too short/);
});

test('a single bad context fails even if the group median passes', () => {
  const report = sample('stress');
  const { metrics, cycles } = report.results[1];
  for (const key of Object.keys(metrics)) {
    if (key.includes('close view')) continue;
    metrics[key] += key.endsWith('per second') ? -0.01 : key === 'Overview, ms' ? 2 : 1;
  }
  Object.assign(cycles[3], { gpuMiB: 513, parts: 25001 });
  summary(report);
  const result = checkPerformance('stress', [report]);
  assert.equal(result.accepted, false);
  assert.deepEqual(
    result.runs.map((r) => r.passed),
    [true, false, true, true, true],
  );
  assert.equal(result.runs[1].violations.length, 15);
});

test('diagnostics retain real cancellation and triangle misses and cannot qualify', () => {
  const old = reference('stress');
  assert.throws(() => checkPerformance('stress', [old]));
  const report = checkPerformance('stress', [old], true);
  assert.deepEqual(report.runs[0].violations, [
    'Scene requests at once',
    'Triangles, single frame with shadows',
  ]);
  assert.equal(checkPerformance('station', [reference('station')], true).accepted, false);
  assert.equal(checkPerformance('stress', [sample('stress')], true).accepted, false);
});

test('rejects invalid provenance, incomplete data and inconsistent samples', () => {
  assert.throws(() => checkPerformance('nuclear', [sample()]));
  assert.throws(() => checkPerformance('station', []));
  assert.throws(() => checkPerformance('station', [sample('station', 4)]));
  const corrupt = [
    (r) => (r.renderer = 'ANGLE (SwiftShader, NVIDIA fallback)'),
    (r) => (r.renderer = 'unknown'),
    (r) => (r.browser = 'other'),
    (r) => (r.fixture = 'stress'),
    (r) => (r.facility = 'HBC-001'),
    (r) => r.partCount++,
    (r) => (r.date = 'invalid'),
    (r) => r.viewport.width--,
    (r) => r.settings.orbitSeconds--,
    (r) => r.settings.repeats--,
    (r) => r.settings.runs--,
    (r) => delete r.settings.peers,
    (r) => r.results.pop(),
    (r) => r.results[0].cycles.pop(),
    (r) => r.results[0].cycles[0].hovers--,
    (r) => (r.results[0].cycles[0].bolt = 'wrong'),
    (r) => (r.results[0].cycles[0].orbitFrames = 0),
    (r) => (r.results[0].cycles[0].heapMiB = NaN),
    (r) => delete r.results[0].cycles[0].alive.Buffer,
    (r) => delete r.results[0].metrics['Hover latency p95, ms'],
    (r) => (r.results[0].metrics['Overview, ms'] = Infinity),
    (r) => (r.results[0].metrics['Scene requests at once'] = 1),
    (r) => (r.results[0].metrics['Triangles, single frame with shadows'] = 100),
    (r) => (r.results[0].metrics['Graphics memory estimate, MiB'] = 1),
    (r) => (r.summary['Requests while hovering'].median = 1),
  ];
  for (const edit of corrupt) {
    const report = sample();
    edit(report);
    assert.throws(() => checkPerformance('station', [report]), String(edit));
  }
});

test('rejects copied runs, mismatched hardware, peers and revisions', () => {
  const first = sample('station', 1);
  assert.throws(() => checkPerformance('station', [first, first]), /timestamp/);
  const copy = sample('station', 4, 1);
  copy.results[2] = structuredClone(first.results[0]);
  copy.results[2].annotation = 'copy';
  summary(copy);
  assert.throws(() => checkPerformance('station', [first, copy]), /Duplicate browser context/);
  for (const field of ['renderer', 'revision', 'browser']) {
    const second = sample('station', 4, 1);
    second[field] = field === 'revision' ? 2 : field === 'renderer' ? 'Intel Iris' : '142.0.1.1';
    assert.throws(() => checkPerformance('station', [first, second]));
  }
  const solo = sample('stress-million', 1, 10);
  assert.throws(() => checkPerformance('stress-million', [concurrent(), solo]), /peer mode/);
});

test('checks 19 active peers and applies the aggregate detail budget to every run', () => {
  const report = concurrent();
  assert(checkPerformance('stress-million', [report]).accepted);
  report.peers.detailMs.p95++;
  const result = checkPerformance('stress-million', [report]);
  assert(!result.accepted);
  for (const run of result.runs) assert.deepEqual(run.violations, ['Peer detail p95, ms']);
  for (const edit of [
    (r) => (r.settings.peers = 0),
    (r) => r.peers.sessions--,
    (r) => delete r.peers,
    (r) => (r.peers.visitsByPeer[3] = 0),
    (r) => r.peers.requests--,
    (r) => (r.peers.elapsedMs = 10),
    (r) => delete r.peers.visitMs.median,
    (r) => (r.peers.detailMs.max = 2),
    (r) => (r.peers.visitMs = { mean: 140, median: 150, p95: 170, max: 400 }),
  ]) {
    const invalid = concurrent();
    edit(invalid);
    assert.throws(() => checkPerformance('stress-million', [invalid]), String(edit));
  }
});

test('CLI separates rejected budgets from invalid input and diagnostics', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'koowayy-report-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'report.json');
  const cli = (...args) =>
    spawnSync(process.execPath, ['check-performance.mjs', ...args, 'station', file], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
    });
  writeFileSync(file, '{malformed}');
  assert.equal(cli().status, 2);
  const report = sample();
  writeFileSync(file, JSON.stringify(report));
  assert.equal(cli().status, 0);
  report.results[0].metrics['Overview, ms']++;
  summary(report);
  writeFileSync(file, JSON.stringify(report));
  assert.equal(cli().status, 1);
  const diagnostic = cli('--diagnostic');
  assert.equal(diagnostic.status, 0);
  assert.equal(JSON.parse(diagnostic.stdout).accepted, false);
});
