import assert from 'node:assert/strict';
import { setMaxListeners } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { distribution, login } from '../../scripts/benchmark-client.mjs';
import { verifyFixture, verifyMillionTiles } from '../../scripts/fixture.mjs';

const { baseURL, count, fixture, id, revision } = workerData;
const path = 'plants/' + id;
const thinkMs = 1000;
const stop = new AbortController();
const { signal } = stop;
setMaxListeners(count + 1, signal);
parentPort.once('message', () => stop.abort());

// The first five reads of scripts/navigation-benchmark.mjs. Pin every visit to the
// publication the measured browser opened and reject incomplete or unrelated replies.
async function visit(request) {
  const start = performance.now();
  const { data: plants } = await request('plants');
  verifyFixture(plants, fixture);
  const [plant] = plants;
  assert.equal(plant.id, id);
  assert.equal(plant.sceneRevision, revision);
  const { data: roots } = await request(path + '/assemblies');
  assert.equal(
    roots.reduce((n, a) => n + a.descendantPartCount, 0),
    plant.partCount,
  );
  if (fixture === 'stress-million') verifyMillionTiles(roots);
  const { data: manifest } = await request(path + '/scene');
  assert.equal(manifest.plantId, id);
  assert.equal(manifest.sceneRevision, revision);

  async function chunk(descriptor) {
    assert(descriptor?.id);
    const answer = await request(path + '/scene/chunks/' + descriptor.id + '?revision=' + revision);
    const { data } = answer;
    assert.equal(data.plantId, id);
    assert.equal(data.sceneRevision, revision);
    assert.equal(data.chunk.id, descriptor.id);
    assert.equal(data.instances.length, descriptor.instanceCount);
    return answer;
  }
  const root = await chunk(manifest.rootChunks[0]);
  const detail = await chunk(root.data.children[0]);
  assert(detail.data.instances.length > 0);
  return { wallMs: performance.now() - start, detailMs: detail.sample.ms };
}

const sessions = [];
const visits = Array(count).fill(0);
const wallMs = [];
const detailMs = [];
let warmed = 0;
let started;
let ended;
let failure;

async function navigate({ request }, index) {
  try {
    await sleep(Math.floor((index * thinkMs) / count), undefined, { signal });
    let first = true;
    while (!signal.aborted) {
      const measuring = started !== undefined;
      const sample = await visit(request);
      if (signal.aborted) break;
      if (first) {
        first = false;
        if (++warmed === count) {
          started = performance.now();
          parentPort.postMessage({ ready: true });
        }
      } else if (measuring) {
        visits[index]++;
        wallMs.push(sample.wallMs);
        detailMs.push(sample.detailMs);
      }
      await sleep(thinkMs, undefined, { signal });
    }
  } catch (error) {
    if (signal.aborted && error.name === 'AbortError') return;
    failure = 'navigation';
    stop.abort();
  }
}

try {
  // Sequential logins avoid consuming the server's concurrent sign-in allowance.
  for (let i = 0; i < count; i++) {
    const session = await login(new URL(baseURL));
    sessions.push(session);
    const { data } = await session.request('auth/me');
    assert.equal(data.username, process.env.KOOWAYY_VIEWER_USERNAME);
  }
  signal.addEventListener(
    'abort',
    () => {
      ended = performance.now();
    },
    { once: true },
  );
  await Promise.all(sessions.map(navigate));
  if (!failure && visits.some((n) => n === 0)) failure = 'sample count';
} catch {
  failure = 'authentication';
} finally {
  const closed = await Promise.allSettled(sessions.map((s) => s.logout()));
  if (closed.some((result) => result.status === 'rejected')) failure = 'logout';
}

// No URLs, cookies, identities, request content or underlying errors cross this boundary.
if (failure) parentPort.postMessage({ failure });
else {
  const summary = {
    sessions: count,
    thinkMs,
    elapsedMs: Math.round(ended - started),
    visitsByPeer: visits,
    visits: wallMs.length,
    requests: 5 * wallMs.length,
    visitMs: distribution(wallMs),
    detailMs: distribution(detailMs),
  };
  parentPort.postMessage({ summary });
}
parentPort.close();
