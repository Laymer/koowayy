// node e2e/check-memory.mjs <station|stress|stress-million> report.json
// Each run must contain 100 post-GC checkpoints with residentSha256 from the memory probe.
// Medians cover cycles 1–34, 35–67 and 68–100. Only exact sets establish comparability.
// Equal counts with changing identities can also signal growth worth investigating.
// Exit 0 for comparable destinations without a growth signal, 1 for investigation or
// incomplete comparisons, 2 for invalid input. This diagnostic never grants acceptance.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkPerformance } from './check-performance.mjs';

const measures = [
  'heapMiB',
  'backingStorageMiB',
  'gpuMiB',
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

function checkpoints(cycles, identify) {
  const groups = new Map();
  for (const [i, cycle] of cycles.entries()) {
    const checkpoint = identify(cycle);
    const key = JSON.stringify(checkpoint);
    if (!groups.has(key)) groups.set(key, { checkpoint, periods: [[], [], []], visits: [] });
    const group = groups.get(key);
    group.periods[Math.floor((3 * i) / cycles.length)].push(cycle);
    group.visits.push(i + 1);
  }
  return [...groups.values()];
}

const complete = ({ periods }) => periods.every((rows) => rows.length > 0);
const size = ({ bolt, parts, chunks }) => ({ bolt, parts, chunks });

function compareRun({ cycles }, index) {
  const destinations = new Set();
  for (const cycle of cycles) {
    assert(cycle.backingStorageMiB !== null, 'Missing post-GC backing storage');
    assert(
      typeof cycle.residentSha256 === 'string' && /^[a-f0-9]{64}$/.test(cycle.residentSha256),
      'Missing or invalid resident set digest',
    );
    destinations.add(cycle.bolt);
  }

  const exact = checkpoints(cycles, (cycle) => ({
    ...size(cycle),
    residentSha256: cycle.residentSha256,
  }));
  const comparisons = exact.filter(complete).map(compare);
  for (const { bolt } of comparisons) destinations.delete(bolt);
  const unmatchedVisits = exact
    .filter((group) => !complete(group))
    .map(({ checkpoint, visits }) => ({ ...checkpoint, visits }));
  const unmatchedCycles = unmatchedVisits.reduce((sum, group) => sum + group.visits.length, 0);

  // A changing resident set can hide growth if each digest is considered in isolation.
  // Keep this weaker comparison separate and skip duplicate work for identical sets.
  const sameSizeComparisons = [];
  for (const group of checkpoints(cycles, size)) {
    if (!complete(group)) continue;
    const sets = new Set(group.periods.flat().map((cycle) => cycle.residentSha256));
    if (sets.size > 1) sameSizeComparisons.push({ ...compare(group), distinctSets: sets.size });
  }
  return {
    run: index + 1,
    matchedCycles: cycles.length - unmatchedCycles,
    unmatchedCycles,
    unmatchedVisits,
    unmatchedDestinations: [...destinations],
    comparisons,
    sameSizeComparisons,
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
    accepted: false,
    comparable: runs.every((run) => !run.unmatchedDestinations.length),
    investigate: runs.some((run) =>
      [...run.comparisons, ...run.sameSizeComparisons].some(({ growth }) => growth.length),
    ),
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
