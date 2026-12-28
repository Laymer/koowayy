// Fixed-memory workload for isolated installations. No authenticated data in reports.
import assert from 'node:assert/strict';
import { createHistogram } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { login } from '../benchmark-client.mjs';
import { navigate } from './navigation.mjs';

const origin = new URL(process.argv[2]);
assert.equal(origin.hostname, '127.0.0.1');
const mode = process.argv[3];
assert(['smoke', 'endurance', 'stress'].includes(mode), 'Expected smoke, endurance or stress');
const fixture = process.env.BENCH_FIXTURE;
const sessions = [];
async function provision(n) {
  while (sessions.length < n) sessions.push(await login(origin));
}

async function pool() {
  const values = {};
  for (const key of ['active', 'pending']) {
    const { data } = await sessions[0].request('/actuator/metrics/hikaricp.connections.' + key);
    values[key] = data.measurements[0].value;
    assert(Number.isFinite(values[key]));
  }
  return values;
}

async function stage(viewers, seconds, overload = false) {
  await provision(viewers);
  const responses = createHistogram();
  const detail = createHistogram();
  const record = (histogram, ms) => histogram.record(Math.max(1, Math.ceil(ms * 1000)));
  const summary = h => Object.fromEntries([50, 95, 99, 100].map(p => ['p' + p, h.percentile(p) / 1000]));
  const start = performance.now();
  const deadline = start + seconds * 1000;
  let errors = 0;
  let stop = false;
  const samples = [];
  const completed = await Promise.allSettled(sessions.slice(0, viewers).map(async ({ request }, i) => {
    let count = 0;
    try {
      while (!stop && performance.now() < deadline) {
        try {
          const cycle = await navigate(request, fixture);
          for (const sample of Object.values(cycle.samples)) record(responses, sample.ms);
          record(detail, cycle.samples.detail.ms);
          count++;
          if (i === 0 && performance.now() - start >= samples.length * 10000) {
            samples.push({ elapsedMs: performance.now() - start, ...await pool() });
          }
        } catch (error) {
          if (!overload || !/returned HTTP 503$/.test(error.message)) throw error;
          errors++;
          await sleep(100);
        }
      }
      return count;
    } catch (error) {
      stop = true;
      throw error;
    }
  }));
  const failed = completed.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
  const elapsedMs = performance.now() - start;
  const counts = completed.map(r => r.value);
  const stats = { viewers, seconds, elapsedMs, minCycles: Math.min(...counts), errors,
    cycles: detail.count, requests: responses.count, requestsPerSecond: responses.count * 1000 / elapsedMs,
    responseMs: summary(responses), detailMs: summary(detail), pool: samples };
  console.log(JSON.stringify(stats));
  assert(elapsedMs >= seconds * 1000 && elapsedMs < seconds * 1000 + 30000, 'Unbounded completion');
  if (!overload) {
    assert(stats.minCycles > 0 && samples.length > 0 && !errors, 'Incomplete workload');
    assert(stats.detailMs.p95 <= 200, 'Detail p95 exceeded 200 ms');
  }
  return errors > 0 || stats.detailMs.p95 > 200;
}

try {
  await provision(20);
  for (const { request } of sessions) await navigate(request, fixture);
  if (mode === 'stress') {
    for (const viewers of [20, 40, 60, 80]) {
      if (await stage(viewers, 15, viewers > 20)) break;
    }
  }
  await stage(20, mode === 'endurance' ? 300 : 15);
  assert.equal((await pool()).pending, 0, 'Connections still queued after load');
} finally {
  const ended = await Promise.allSettled(sessions.map(s => s.logout()));
  assert(ended.every(result => result.status === 'fulfilled'), 'Session cleanup failed');
}
