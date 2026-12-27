// node e2e/check-memory.mjs <station|stress|stress-million> report.json
// Each run must contain 100 post-GC checkpoints. Medians cover cycles 1–34, 35–67 and 68–100.
// Exit 0 for comparable destinations without a growth signal, 1 for investigation or
// incomplete comparisons, 2 for invalid input. This diagnostic never grants acceptance.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkPerformance } from './check-performance.mjs';

const measures = [
  'heapMiB',
  'backingStorageMiB',
  'Buffer',
  'Texture',
  'Program',
  'VertexArray',
  'Framebuffer',
];

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function compare({ checkpoint, periods, visits }) {
  const samples = {};
  const growth = [];
  for (const key of measures) {
    const bands = periods.map((rows) =>
      rows.map((row) => (key.endsWith('MiB') ? row[key] : row.alive[key])),
    );
    const medians = bands.map(median);
    const values = bands.flat();
    const first = values[0];
    const last = values.at(-1);
    samples[key] = { first, medians, last, delta: last - first };
    // Compare noisy levels across thirds and catch repeated increments on a plateau.
    // A single jump alone is insufficient. Neither pattern proves a leak.
    const rising = medians[0] < medians[1] && medians[1] < medians[2];
    const neverFalls = values.every((value, i) => !i || value >= values[i - 1]);
    if ((rising || neverFalls) && new Set(values).size >= 3) growth.push(key);
  }
  return { ...checkpoint, visits, samples, growth };
}

function compareRun({ cycles }, index) {
  const destinations = new Set();
  const groups = new Map();
  for (const [i, cycle] of cycles.entries()) {
    assert(cycle.backingStorageMiB !== null, 'Missing post-GC backing storage');
    const { bolt, parts, chunks, gpuMiB } = cycle;
    destinations.add(bolt);
    const checkpoint = { bolt, parts, chunks, gpuMiB };
    const key = JSON.stringify(checkpoint);
    if (!groups.has(key)) groups.set(key, { checkpoint, periods: [[], [], []], visits: [] });
    const group = groups.get(key);
    group.periods[Math.floor((3 * i) / cycles.length)].push(cycle);
    group.visits.push(i + 1);
  }

  const comparisons = [];
  let unmatchedCycles = 0;
  for (const group of groups.values()) {
    if (group.periods.some((rows) => !rows.length)) {
      unmatchedCycles += group.visits.length;
      continue;
    }
    destinations.delete(group.checkpoint.bolt);
    comparisons.push(compare(group));
  }
  return {
    run: index + 1,
    matchedCycles: cycles.length - unmatchedCycles,
    unmatchedCycles,
    unmatchedDestinations: [...destinations],
    comparisons,
  };
}

export function checkMemory(fixture, report) {
  const { peers } = checkPerformance(fixture, [report], true);
  assert(report.settings.repeats === 100, 'Need 100 cycles in each browser context');
  const runs = report.results.map(compareRun);
  return {
    fixture,
    peers,
    diagnostic: true,
    comparable: runs.every((run) => !run.unmatchedDestinations.length),
    investigate: runs.some((run) => run.comparisons.some(({ growth }) => growth.length)),
    runs,
  };
}

if (import.meta.main) {
  try {
    assert(process.argv.length === 4, 'Supply one fixture and one report');
    const result = checkMemory(process.argv[2], JSON.parse(readFileSync(process.argv[3], 'utf8')));
    console.log(JSON.stringify(result, null, 2));
    if (!result.comparable || result.investigate) process.exitCode = 1;
  } catch (error) {
    console.error(
      error.code === 'ERR_ASSERTION' ? error.message : 'Unreadable or malformed benchmark report',
    );
    process.exitCode = 2;
  }
}
