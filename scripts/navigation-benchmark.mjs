// Fixed authenticated read workload. See docs/scene-benchmark.md for scope.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { distribution, login, summarize } from './benchmark-client.mjs';
import { navigationWashers, verifyFixture, verifyMillionTiles } from './fixture.mjs';

const origin = new URL(process.argv[2]);
const fixture = process.env.BENCH_FIXTURE;
const runs = Number(process.env.BENCH_RUNS);
const warmup = Number(process.env.BENCH_WARMUP);
const viewers = Number(process.env.BENCH_VIEWERS);
const washers = navigationWashers(fixture);
assert(Number.isSafeInteger(runs) && runs >= 1, 'Invalid BENCH_RUNS');
assert(process.env.BENCH_WARMUP?.trim() && Number.isSafeInteger(warmup) && warmup >= 0, 'Invalid BENCH_WARMUP');
assert([1, 20].includes(viewers), 'Set BENCH_VIEWERS to 1 or 20');

async function navigate(request, capture) {
  const samples = {};
  async function get(name, path) {
    const { data, sample } = await request(path);
    samples[name] = sample;
    if (capture) capture[name] = data;
    return data;
  }

  const start = performance.now();
  const plants = await get('plants', 'plants');
  verifyFixture(plants, fixture);
  const [plant] = plants;
  const path = 'plants/' + plant.id;
  const roots = await get('assemblies', path + '/assemblies');
  assert.equal(roots.reduce((n, a) => n + a.descendantPartCount, 0), plant.partCount);
  if (fixture === 'stress-million') verifyMillionTiles(roots);
  const manifest = await get('manifest', path + '/scene');
  assert.equal(manifest.plantId, plant.id);
  assert.equal(manifest.sceneRevision, plant.sceneRevision);

  async function chunk(name, descriptor) {
    const data = await get(name, path + '/scene/chunks/' + descriptor.id +
      '?revision=' + plant.sceneRevision);
    assert.equal(data.plantId, plant.id);
    assert.equal(data.sceneRevision, plant.sceneRevision);
    assert.equal(data.chunk.id, descriptor.id);
    assert.equal(data.instances.length, descriptor.instanceCount);
    return data;
  }
  const root = await chunk('root', manifest.rootChunks[0]);
  const detail = await chunk('detail', root.children[0]);
  assert(detail.instances.length > 0);

  const search = await get('search', 'catalogue/definitions?q=PW-W-17');
  const definition = search.items.find(item => item.code === 'PW-W-17');
  assert(definition, 'Missing washer definition');
  const occurrences = 'catalogue/definitions/' + definition.id + '/instances?page=';
  const first = await get('firstPage', occurrences + '0');
  assert.equal(first.totalElements, washers);
  assert.equal(first.page, 0);
  assert.equal(first.items.length, first.size);
  const lastPage = Math.ceil(first.totalElements / first.size) - 1;
  const midpoint = Math.floor(first.totalElements / (2 * first.size));
  const middle = await get('middlePage', occurrences + midpoint);
  assert.equal(middle.page, midpoint);
  assert.equal(middle.totalElements, first.totalElements);
  assert.equal(middle.items.length, first.size);
  const last = await get('lastPage', occurrences + lastPage);
  assert.equal(last.page, lastPage);
  assert.equal(last.totalElements, first.totalElements);
  assert.equal(last.items.length, last.totalElements - first.size * lastPage);

  const target = last.items.at(-1);
  assert.equal(target.plantId, plant.id);
  assert.equal(target.definitionId, definition.id);
  const partPath = path + '/parts/' + target.id;
  const part = await get('part', partPath);
  const location = await get('location', partPath + '/location');
  assert.equal(part.id, target.id);
  assert.equal(part.definition.id, definition.id);
  assert.equal(location.partId, target.id);
  assert.equal(location.assemblyPath.at(-1).id, target.parentAssemblyId);
  return {
    wallMs: performance.now() - start,
    decodeMs: Object.values(samples).reduce((sum, s) => sum + s.decodeMs, 0),
    samples,
  };
}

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
      cycles.push(await navigate(request, viewer === 0 && i === 0 ? capture : undefined));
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
