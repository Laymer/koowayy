import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMemory } from './check-memory.mjs';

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
  }));
  return report;
}

test('compares every matching resident set per destination and counts unmatched samples', () => {
  const report = sample();
  const { cycles } = report.results[0];
  for (let i = 0; i < 100; i += 20) cycles[i].parts--;
  cycles[1].parts--;
  cycles[2].chunks--;
  cycles[3].gpuMiB--;
  const result = checkMemory('stress', report);
  assert(result.diagnostic && result.comparable && !result.investigate);
  const [run] = result.runs;
  assert.equal(run.comparisons.length, 11);
  assert.equal(run.matchedCycles, 97);
  assert.equal(run.unmatchedCycles, 3);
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
