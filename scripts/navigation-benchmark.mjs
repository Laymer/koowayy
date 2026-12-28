// Fixed authenticated read workload. See docs/scene-benchmark.md for scope.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { distribution, login, summarize } from './benchmark-client.mjs';
import { navigate } from './qa/navigation.mjs';

const origin = new URL(process.argv[2]);
const fixture = process.env.BENCH_FIXTURE;
const runs = Number(process.env.BENCH_RUNS);
const warmup = Number(process.env.BENCH_WARMUP);
const viewers = Number(process.env.BENCH_VIEWERS);
assert(Number.isSafeInteger(runs) && runs >= 1, 'Invalid BENCH_RUNS');
assert(process.env.BENCH_WARMUP?.trim() && Number.isSafeInteger(warmup) && warmup >= 0, 'Invalid BENCH_WARMUP');
assert([1, 20].includes(viewers), 'Set BENCH_VIEWERS to 1 or 20');

// Compare one complete cycle outside the timed interval. Ignore object key order,
// preserving array order (including the order of paginated results).
function digest(capture) {
  const canonical = JSON.stringify(capture, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
  return createHash('sha256').update(canonical).digest('hex');
}

const sessions = [];
async function measure(count, capture) {
  const start = performance.now();
  // Each viewer starts the next cycle immediately, without a barrier per cycle.
  const results = await Promise.allSettled(sessions.map(async ({ request }, viewer) => {
    const cycles = [];
    for (let i = 0; i < count; i++) {
      cycles.push(await navigate(request, fixture, viewer === 0 && i === 0 ? capture : undefined));
    }
    return cycles;
  }));
  const elapsedMs = performance.now() - start;
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
  const cycles = results.flatMap(r => r.value);
  const endpoints = Object.fromEntries(Object.keys(cycles[0].samples).map(name =>
    [name, summarize(cycles.map(c => c.samples[name]))]));
  const requests = cycles.length * Object.keys(endpoints).length;
  return {
    cycles: cycles.length, requests, elapsedMs,
    requestsPerSecond: requests * 1000 / elapsedMs,
    wallMs: distribution(cycles.map(c => c.wallMs)),
    decodeMs: distribution(cycles.map(c => c.decodeMs)),
    endpoints,
  };
}

try {
  // Avoid simultaneous login attempts. Each client owns a separate cookie jar.
  for (let i = 0; i < viewers; i++) sessions.push(await login(origin));
  const warming = warmup ? await measure(warmup) : undefined;
  const capture = {};
  const measured = await measure(runs, capture);
  console.log(JSON.stringify({
    node: process.version, fixture, viewers, runs, warmup,
    revision: capture.plants[0].sceneRevision,
    firstCycleSha256: digest(capture),
    warmupWallMs: warming?.wallMs,
    ...measured,
  }, null, 2));
} finally {
  await Promise.all(sessions.map(s => s.logout()));
}
