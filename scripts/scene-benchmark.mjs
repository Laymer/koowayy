// Run with Node.js. See docs/scene-benchmark.md for setup and metric definitions.
import { verifyFixture } from './fixture.mjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { gunzipSync } from 'node:zlib';

const origin = new URL(process.argv[2] ?? 'http://localhost:8080');
const selector = process.argv[3];
const password = process.env.KOOWAYY_VIEWER_PASSWORD;
const username = process.env.KOOWAYY_VIEWER_USERNAME ?? 'viewer';
const runs = Number(process.env.BENCH_RUNS ?? 5);
const warmup = Number(process.env.BENCH_WARMUP ?? 1);
assert(password, 'Set KOOWAYY_VIEWER_PASSWORD');
assert(Number.isSafeInteger(runs) && runs >= 1, 'Invalid BENCH_RUNS');
assert(Number.isSafeInteger(warmup) && warmup >= 0, 'Invalid BENCH_WARMUP');
assert(!origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash,
  'Supply an origin only, without credentials or path');
assert(origin.protocol === 'https:' ||
  (origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)),
  'Use HTTPS outside localhost');

const transport = origin.protocol === 'https:' ? https : http;
const cookies = new Map();

// The raw HTTP response stream retains the gzip body, unlike fetch().
async function request(path, token, body = '') {
  const headers = {
    'Accept-Encoding': 'gzip',
    Cookie: [...cookies].map(([key, value]) => key + '=' + value).join('; '),
  };
  if (token) {
    headers['X-XSRF-TOKEN'] = token;
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const options = { method: token ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(60000) };
  const start = performance.now();
  const response = await new Promise((resolve, reject) => {
    transport.request(new URL(path.startsWith('/actuator/metrics/') ? path : '/api/v1/' + path, origin), options, resolve)
      .on('error', reject).end(body);
  });
  const buffers = [];
  for await (const buffer of response) buffers.push(buffer);
  const ms = performance.now() - start;
  assert([200, 204].includes(response.statusCode), path + ' returned HTTP ' + response.statusCode);
  for (const cookie of response.headers['set-cookie'] ?? []) {
    const pair = cookie.split(';')[0];
    const i = pair.indexOf('=');
    if (pair.length === i + 1) cookies.delete(pair.slice(0, i));
    else cookies.set(pair.slice(0, i), pair.slice(i + 1));
  }
  const encoding = response.headers['content-encoding'] ?? 'identity';
  assert(['gzip', 'identity'].includes(encoding), 'Unexpected encoding ' + encoding);
  const wire = Buffer.concat(buffers);
  const decoded = encoding === 'gzip' ? gunzipSync(wire) : wire;
  return {
    data: decoded.length ? JSON.parse(decoded) : null,
    sample: { ms, encoding, wireBytes: wire.length, decodedBytes: decoded.length },
  };
}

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

function distribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  const round = x => Number(x.toFixed(3));
  return {
    median: round((sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2),
    p95: round(sorted[Math.ceil(n * 0.95) - 1]),
    max: round(sorted[n - 1]),
  };
}

function summarize(samples) {
  if (!samples.length) return null;
  return {
    requests: samples.length,
    gzipResponses: samples.filter(s => s.encoding === 'gzip').length,
    ms: distribution(samples.map(s => s.ms)),
    wireBytes: distribution(samples.map(s => s.wireBytes)),
    decodedBytes: distribution(samples.map(s => s.decodedBytes)),
  };
}

async function benchmark(plant) {
  const measured = [];
  for (let i = -warmup; i < runs; i++) {
    const pass = await traverse(plant);
    if (i >= 0) measured.push(pass);
  }
  const chunks = measured.flatMap(pass => pass.chunks);
  const manifest = summarize(measured.map(pass => pass.manifest));
  const detail = summarize(chunks.filter(c => c.instanceCount > 0));
  return {
    code: plant.code, id: plant.id, revision: plant.sceneRevision, verifiedParts: plant.partCount,
    roots: measured[0].rootCount, chunksPerRun: measured[0].chunks.length,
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

async function csrf() {
  const { data } = await request('auth/csrf');
  assert(data.token, 'Missing CSRF token');
  return data.token;
}

await request('auth/login', await csrf(), new URLSearchParams({ username, password }).toString());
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
  await request('auth/logout', await csrf());
}
