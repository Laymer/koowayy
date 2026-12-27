import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMemory } from './check-memory.mjs';

const digest = (index) => index.toString(16).padStart(64, '0');

// Keep the actual benchmark keys and route. Only synthetic tests repeat old samples.
function sample(fixture = 'stress') {
  const file = new URL('../docs/evidence/p11-viewer/' + fixture + '-a9abe26.json', import.meta.url);
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const run = report.results[0];
  const cycles = run.cycles;
  report.settings.repeats = 100;
  run.cycles = Array.from({ length: 100 }, (_, i) => ({
    ...structuredClone(cycles.at(-1)),
    bolt: cycles[i % cycles.length].bolt,
    residentSha256: digest(0),
  }));
  return report;
}

test('compares every matching resident set per destination and counts unmatched samples', () => {
  const report = sample();
  const { cycles } = report.results[0];
  for (let i = 0; i < 100; i += 20) cycles[i].parts--;
  cycles[1].parts--;
  cycles[2].chunks--;
  cycles[3].residentSha256 = digest(1);
  const result = checkMemory('stress', report);
  assert(result.diagnostic && !result.accepted && result.comparable && !result.investigate);
  const [run] = result.runs;
  assert.equal(run.comparisons.length, 11);
  assert.equal(run.matchedCycles, 97);
  assert.equal(run.unmatchedCycles, 3);
  assert.deepEqual(
    run.unmatchedVisits.map(({ visits }) => visits),
    [[2], [3], [4]],
  );
  assert.equal(run.unmatchedVisits[2].residentSha256, digest(1));
  assert.equal(run.sameSizeComparisons.length, 1);
  assert.equal(run.sameSizeComparisons[0].distinctSets, 2);
  assert.deepEqual(run.unmatchedDestinations, []);
  const groups = run.comparisons.filter(({ bolt }) => bolt === cycles[0].bolt);
  assert.deepEqual(
    groups.map(({ visits }) => visits),
    [
      [1, 21, 41, 61, 81],
      [11, 31, 51, 71, 91],
    ],
  );
});

// A memory estimate that returns to the baseline once in each third used to split
// into 98 groups, with only the three baseline observations ever compared.
function risingGpu() {
  const report = sample('station');
  const { cycles, metrics } = report.results[0];
  const base = cycles[0].gpuMiB;
  for (const [i, cycle] of cycles.entries()) {
    if (![0, 34, 67].includes(i)) cycle.gpuMiB += i;
  }
  const key = 'Graphics memory estimate, MiB';
  metrics[key] = base + 99;
  report.summary[key] = { median: metrics[key], p95: metrics[key] };
  return report;
}

test('measures rising GPU memory across an otherwise identical resident set', () => {
  const report = risingGpu();
  const result = checkMemory('station', report);
  assert(result.comparable && result.investigate);
  const [run] = result.runs;
  assert.equal(run.matchedCycles, 100);
  assert.deepEqual(run.unmatchedVisits, []);
  assert.deepEqual(run.sameSizeComparisons, []);
  const [comparison] = run.comparisons;
  assert.equal(comparison.residentSha256, digest(0));
  assert.deepEqual(comparison.growth, ['gpuMiB']);
  assert.equal(comparison.samples.gpuMiB.delta, 99);
});

test('scores equal-size trends even when most visits have a different resident set', () => {
  const report = risingGpu();
  const { cycles } = report.results[0];
  for (const [i, cycle] of cycles.entries()) {
    if (![0, 34, 67].includes(i)) cycle.residentSha256 = digest(i);
  }
  const result = checkMemory('station', report);
  assert(result.comparable && result.investigate);
  const [run] = result.runs;
  assert.equal(run.matchedCycles, 3);
  assert.deepEqual(run.comparisons[0].visits, [1, 35, 68]);
  assert.deepEqual(run.comparisons[0].growth, []);
  assert.equal(run.unmatchedCycles, 97);
  assert.equal(run.unmatchedVisits.length, 97);
  const [sameSize] = run.sameSizeComparisons;
  assert.equal(sameSize.distinctSets, 98);
  assert.equal(sameSize.visits.length, 100);
  assert.deepEqual(sameSize.growth, ['gpuMiB']);
});

test('equal sizes never substitute for matching identities across all three periods', () => {
  const report = sample('station');
  for (const [i, cycle] of report.results[0].cycles.entries()) {
    cycle.residentSha256 = digest(Math.floor((3 * i) / 100));
    cycle.heapMiB += i;
  }
  const result = checkMemory('station', report);
  assert(!result.comparable && result.investigate);
  const [run] = result.runs;
  assert.deepEqual(run.comparisons, []);
  assert.equal(run.unmatchedCycles, 100);
  assert.deepEqual(
    run.unmatchedVisits.map(({ visits }) => visits.length),
    [34, 33, 33],
  );
  assert.deepEqual(run.sameSizeComparisons[0].growth, ['heapMiB']);
  assert.equal(run.sameSizeComparisons[0].distinctSets, 3);
});

test('flags rising medians and repeated increases without flagging one-time allocation', () => {
  const report = sample('station');
  report.results[0].cycles.forEach((c, i) => {
    c.heapMiB = 10 + Math.floor((3 * i) / 100) + (i % 5 === 0 ? 2 : 0);
    c.backingStorageMiB = 15 + i / 100;
    c.alive.Buffer += i >= 98 ? i - 97 : 0;
    c.alive.Program += i >= 20 ? 1 : 0;
    c.alive.Framebuffer += i % 2;
  });
  const result = checkMemory('station', report);
  assert(result.comparable && result.investigate);
  const [{ samples, growth }] = result.runs[0].comparisons;
  assert.deepEqual(samples.heapMiB, { first: 12, medians: [10, 11, 12], last: 12, delta: 0 });
  assert.equal(samples.Program.delta, 1);
  assert.deepEqual(growth, ['heapMiB', 'backingStorageMiB', 'Buffer']);
  assert.deepEqual(Object.keys(samples), [
    'heapMiB',
    'backingStorageMiB',
    'gpuMiB',
    'Buffer',
    'Texture',
    'Program',
    'VertexArray',
    'Framebuffer',
  ]);
});

test('cannot fill missing periods with another browser context or a different bolt', () => {
  const report = sample();
  const other = structuredClone(report.results[0]);
  report.results.push(other);
  report.settings.runs = 2;
  for (let i = 0; i < 100; i += 10) {
    const run = i < 34 ? report.results[0] : other;
    run.cycles[i].chunks--;
  }
  const result = checkMemory('stress', report);
  assert(!result.comparable);
  for (const run of result.runs) {
    assert.equal(run.unmatchedCycles, 10);
    assert.deepEqual(run.unmatchedDestinations, [other.cycles[0].bolt]);
  }
});

test('a single step can split an even-sized middle period without sustained growth', () => {
  const report = sample();
  report.results[0].cycles.forEach((c, i) => (c.alive.Program = i < 50 ? 5 : 6));
  const result = checkMemory('stress', report);
  assert.deepEqual(result.runs[0].comparisons[4].samples.Program.medians, [5, 5.5, 6]);
  assert(!result.investigate);
});

test('requires a valid hardware report, 100 cycles per run and complete memory samples', () => {
  for (const edit of [
    (r) => (r.renderer = 'SwiftShader'),
    (r) => (r.results[0].cycles[0].bolt = 'wrong'),
    (r) => (r.results[0].cycles[10].backingStorageMiB = null),
    (r) => delete r.results[0].cycles[30].alive.Texture,
    (r) => delete r.results[0].cycles[40].heapMiB,
    (r) => delete r.results[0].cycles[50].residentSha256,
    (r) => (r.results[0].cycles[60].residentSha256 = 'f'.repeat(63)),
    (r) => (r.results[0].cycles[70].residentSha256 = 'A'.repeat(64)),
    (r) => (r.results[0].cycles[80].residentSha256 = 'z'.repeat(64)),
    (r) => (r.results[0].cycles[90].residentSha256 = [digest(0)]),
    (r) => {
      r.settings.repeats--;
      r.results[0].cycles.pop();
    },
  ]) {
    const report = sample();
    edit(report);
    assert.throws(() => checkMemory('stress', report), String(edit));
  }
});

test('CLI distinguishes comparable samples, growth, unmatched evidence and invalid input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'koowayy-memory-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'report.json');
  const cli = (...args) =>
    spawnSync(process.execPath, ['check-memory.mjs', 'stress', file, ...args], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
    });
  assert.equal(cli().status, 2);
  const report = sample();
  writeFileSync(file, JSON.stringify(report));
  assert.equal(cli().status, 0);
  assert.equal(cli(file).status, 2);
  report.results[0].cycles.forEach((c, i) => (c.alive.Texture += i));
  writeFileSync(file, JSON.stringify(report));
  assert.equal(cli().status, 1);
  report.results[0].cycles.forEach((c, i) => (c.parts -= i));
  writeFileSync(file, JSON.stringify(report));
  const unmatched = cli();
  assert.equal(unmatched.status, 1);
  const outcome = JSON.parse(unmatched.stdout);
  assert.equal(outcome.runs[0].unmatchedCycles, 100);
  assert(!outcome.comparable);
});
