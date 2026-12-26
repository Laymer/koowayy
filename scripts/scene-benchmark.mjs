// Run with Node.js. See docs/scene-benchmark.md for setup and metric definitions.
import { verifyFixture } from './fixture.mjs';
import assert from 'node:assert/strict';
import { distribution, login, summarize } from './benchmark-client.mjs';

const origin = new URL(process.argv[2] ?? 'http://localhost:8080');
const selector = process.argv[3];
const runs = Number(process.env.BENCH_RUNS ?? 5);
const warmup = Number(process.env.BENCH_WARMUP ?? 1);
assert(Number.isSafeInteger(runs) && runs >= 1, 'Invalid BENCH_RUNS');
assert(Number.isSafeInteger(warmup) && warmup >= 0, 'Invalid BENCH_WARMUP');

function checkScene(payload, plant) {
  assert.equal(payload.plantId, plant.id);
  assert.equal(payload.sceneRevision, plant.sceneRevision);
  const materials = new Set(payload.materials.map(m => m.id));
  const assemblies = new Set((payload.rootAssemblies ?? payload.assemblies).map(a => a.id));
  for (const { assemblyId, materialId } of payload.proxies) {
    assert(assemblies.has(assemblyId), 'Missing proxy assembly ' + assemblyId);
    assert(materials.has(materialId), 'Missing proxy material ' + materialId);
  }
  return { materials, assemblies };
}

async function traverse(plant) {
  const path = 'plants/' + plant.id + '/scene';
  const { data: manifest, sample } = await request(path);
  checkScene(manifest, plant);
  const instances = new Set();
  const visited = new Set();
  const queue = [...manifest.rootChunks];
  const chunks = [];
  const initial = { wireBytes: sample.wireBytes, decodedBytes: sample.decodedBytes };
  for (const descriptor of queue) {
    const { id, instanceCount } = descriptor;
    assert(!visited.has(id), 'Duplicate or cyclic chunk ' + id);
    visited.add(id);
    const { data, sample: chunk } = await request(path + '/chunks/' + id + '?revision=' + plant.sceneRevision);
    const { materials, assemblies } = checkScene(data, plant);
    assert.deepEqual(data.chunk, descriptor);
    assert.equal(data.instances.length, instanceCount, 'Wrong direct count for ' + id);
    assert(assemblies.has(descriptor.assemblyId), 'Missing chunk assembly for ' + id);
    for (const [key, definition] of Object.entries(data.definitions)) {
      assert.equal(definition.id, key);
      assert(materials.has(definition.materialId),
        'Missing material on ' + key);
    }
    for (const part of data.instances) {
      assert(part.id && !instances.has(part.id), 'Missing or repeated instance ID ' + part.id);
      instances.add(part.id);
      assert(assemblies.has(part.parentAssemblyId), 'Missing assembly for ' + part.id);
      assert(Object.hasOwn(data.definitions, part.definitionId), 'Missing definition for ' + part.id);
    }
    if (visited.size <= manifest.rootChunks.length) {
      initial.wireBytes += chunk.wireBytes;
      initial.decodedBytes += chunk.decodedBytes;
    }
    chunks.push({ ...chunk, id, instanceCount });
    queue.push(...data.children);
  }
  assert.equal(instances.size, plant.partCount, 'Incomplete scene for ' + plant.code);
  return { manifest: sample, rootCount: manifest.rootChunks.length, initial, chunks };
}

async function benchmark(plant) {
  const measured = [];
  let firstWarmup;
  for (let i = -warmup; i < runs; i++) {
    const start = performance.now();
    const pass = await traverse(plant);
    pass.wallMs = performance.now() - start;
    pass.decodeMs = pass.chunks.reduce((sum, c) => sum + c.decodeMs, pass.manifest.decodeMs);
    if (i < 0 && !firstWarmup) firstWarmup = { wallMs: pass.wallMs, decodeMs: pass.decodeMs };
    if (i >= 0) measured.push(pass);
  }
  const chunks = measured.flatMap(pass => pass.chunks);
  const manifest = summarize(measured.map(pass => pass.manifest));
  const detail = summarize(chunks.filter(c => c.instanceCount > 0));
  return {
    code: plant.code, id: plant.id, revision: plant.sceneRevision, verifiedParts: plant.partCount,
    roots: measured[0].rootCount, chunksPerRun: measured[0].chunks.length,
    firstWarmup,
    wallMs: distribution(measured.map(p => p.wallMs)),
    decodeMs: distribution(measured.map(p => p.decodeMs)),
    manifest,
    manifestAndRoots: {
      wireBytes: distribution(measured.map(p => p.initial.wireBytes)),
      decodedBytes: distribution(measured.map(p => p.initial.decodedBytes)),
    },
    allChunks: summarize(chunks), detail,
    largestChunkId: chunks.toSorted((a, b) => b.wireBytes - a.wireBytes)[0]?.id,
    withinBudget: {
      manifestMax500KiB: manifest.wireBytes.max <= 500 * 1024,
      manifestAndRootsMax500KiB: measured.every(pass => pass.initial.wireBytes <= 500 * 1024),
      detailMedian250KiB: detail && detail.wireBytes.median <= 250 * 1024,
      detailP95Within200ms: detail && detail.ms.p95 <= 200,
    },
  };
}

// Collect only explicitly allowed aggregates after the timed passes.
async function diagnostics() {
  await request('catalogue/definitions?size=1');
  const metrics = {};
  for (const name of [
    'application.started.time', 'application.ready.time',
    'hikaricp.connections.active', 'hikaricp.connections.pending', 'http.server.requests',
    'koowayy.query?tag=area:scene', 'koowayy.query?tag=area:catalogue',
  ]) {
    const { data } = await request('/actuator/metrics/' + name);
    metrics[name] = { unit: data.baseUnit, measurements: data.measurements };
  }
  return metrics;
}

const { request, logout } = await login(origin);
try {
  const { data } = await request('plants');
  if (process.env.BENCH_FIXTURE !== undefined) verifyFixture(data, process.env.BENCH_FIXTURE);
  const plants = data.filter(p => !selector || p.code === selector || p.id === selector);
  assert(plants.length, 'No matching plants');
  const results = [];
  for (const plant of plants) results.push(await benchmark(plant));
  const metrics = process.env.BENCH_METRICS === '1' ? await diagnostics() : undefined;
  console.log(JSON.stringify({ node: process.version, runs, warmup, results, metrics }, null, 2));
} finally {
  await logout();
}
