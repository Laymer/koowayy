import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { identifyFixture } from '../scripts/fixture.mjs';

const origin = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080';
assert(URL.canParse(origin), 'Invalid E2E_BASE_URL');
const base = new URL(origin);
assert(!base.username && !base.password && base.pathname === '/' && !base.search && !base.hash,
  'E2E_BASE_URL must be an origin without credentials');
assert(base.protocol === 'https:' ||
  (base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)),
  'Use HTTPS outside localhost');
const password = process.env.E2E_PASSWORD;
assert(password, 'Set E2E_PASSWORD');

const api = parse(readFileSync(new URL('openapi/openapi.yaml', import.meta.url), 'utf8'));
const operations = new Map();
for (const [path, methods] of Object.entries(api.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    if (!operation.operationId) continue;
    operations.set(operation.operationId, { ...operation, method: method.toUpperCase(), path });
  }
}
const ajv = new Ajv2020();
addFormats(ajv);
ajv.addKeyword('components');
ajv.addKeyword('discriminator');
const validators = new Map();
const cookies = new Map();
const covered = new Set();
const protectedReads = new Map();

function validate(name, schema, value) {
  // Keep the OpenAPI document's local pointer structure for nested schemas.
  if (!validators.has(schema)) {
    validators.set(schema, ajv.compile({ components: { schemas: api.components.schemas }, ...schema }));
  }
  const check = validators.get(schema);
  // Report the field and constraint only. Never log response bodies or credentials.
  if (!check(value)) throw new Error(name + ' ' + ajv.errorsText(check.errors));
}

async function call(name, { params = {}, query = {}, form, status = 200 } = {}) {
  const operation = operations.get(name);
  const path = operation.path.replace(/\{(\w+)\}/g, (_, key) => {
    assert(params[key], name + ' missing path parameter ' + key);
    return encodeURIComponent(params[key]);
  });
  const url = new URL(api.servers[0].url + path, base);
  assert(url.origin === base.origin, 'Expected a same-origin API');
  url.search = new URLSearchParams(query);
  const headers = { Cookie: [...cookies].map(([key, value]) => key + '=' + value).join('; ') };
  if (operation.method === 'POST') {
    assert(cookies.has('XSRF-TOKEN'), 'Missing CSRF cookie');
    headers['X-XSRF-TOKEN'] = cookies.get('XSRF-TOKEN');
  }
  if (form) validate(name, operation.requestBody.content['application/x-www-form-urlencoded'].schema, form);
  const response = await fetch(url, {
    method: operation.method, headers, body: form && new URLSearchParams(form),
    redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';')[0];
    const split = pair.indexOf('=');
    const key = pair.slice(0, split);
    if (['JSESSIONID', 'XSRF-TOKEN'].includes(key)) cookies.set(key, pair.slice(split + 1));
  }
  assert.equal(response.status, status, name + ' HTTP status');
  const spec = operation.responses[status] ?? (status >= 400 && operation.responses.default);
  assert(spec, name + ' has no documented response for ' + status);
  const contract = spec.$ref ? api.components.responses[spec.$ref.split('/').at(-1)] : spec;
  if (response.ok) {
    covered.add(name);
    if (operation.method === 'GET' && name !== 'csrf' && !protectedReads.has(name)) {
      protectedReads.set(name, { params, query });
    }
  }
  if (!contract.content) {
    assert.equal((await response.arrayBuffer()).byteLength, 0, name + ' unexpected response body');
    return;
  }
  const type = response.headers.get('content-type')?.split(';')[0];
  const schema = contract.content[type]?.schema;
  assert(schema, name + ' unexpected response media type');
  if (type === 'model/gltf-binary') {
    const bytes = Buffer.from(await response.arrayBuffer());
    assert(bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'glTF' &&
      bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, 'Invalid GLB header');
    return;
  }
  const value = await response.json().catch(() => { throw new Error(name + ' invalid JSON'); });
  validate(name, schema, value);
  if (!response.ok) assert.equal(value.status, status);
  return value;
}

async function checkGrid(plant, installations, roots) {
  const city = installations.find(p => p.code === 'HBC-001');
  if (plant.code === 'MNP-001') {
    const grid = roots.find(a => a.code === 'GRID');
    const flow = grid.properties.energyFlow;
    assert.equal(flow.cityId, city?.id);
    assert.equal(grid.descendantPartCount, city ? 2653 : 1244);
    const children = parentId => call('assemblies', { params: { id: plant.id }, query: { parentId } });
    const annex = (await children(grid.id)).find(a => a.code === 'ANNEX');
    if (!city) {
      assert.equal(annex, undefined);
      assert.equal(flow.reserveUnits, undefined);
      return;
    }
    const units = await children(annex.id);
    assert.equal(units.length, 16);
    assert.equal(flow.reserveUnits, units.length);
    assert.equal(flow.reserveUnitMw, 300);
    assert.equal(flow.reservePaths.length, units.length);
    assert.deepEqual(units.map(a => a.code).sort(), units.map((_, i) => 'SMR-' + String(i + 1).padStart(2, '0')));
    for (const unit of units) assert.equal(unit.properties.netPowerMw, flow.reserveUnitMw);
  }
  if (plant.code !== 'HBC-001') return;

  const intake = roots.find(a => a.code === 'INTAKE').properties.cityGrid;
  assert.equal(intake.plantId, installations.find(p => p.code === 'MNP-001').id);
  assert.equal(intake.reserveUnits, 16);
  assert.equal(intake.reserveUnitMw, 300);
  const districts = roots.filter(a => a.code !== 'INTAKE');
  assert.equal(districts.length, 18);
  assert.equal(intake.paths.length, districts.length);
  const feeders = districts.map(a => a.properties.feeder).sort((a, b) => a - b);
  assert.deepEqual(feeders, districts.map((_, i) => i + 1));
  assert.equal(districts.reduce((sum, a) => sum + a.properties.demandMw, 0), 5708);
}

async function facility(plant, installations) {
  const params = { id: plant.id };
  assert.deepEqual(await call('plant', { params }), plant);
  const [root] = await call('assemblies', { params });
  await call('assembly', { params: { ...params, assemblyId: root.id } });
  await call('assemblies', { params, query: { parentId: root.id } });
  const scene = await call('scene', { params });
  assert.equal(scene.plantId, plant.id);
  assert.equal(scene.sceneRevision, plant.sceneRevision);
  await checkGrid(plant, installations, scene.rootAssemblies);
  const queue = [...scene.rootChunks];
  const seen = new Set();
  const revision = scene.sceneRevision;
  await call('sceneChunk', {
    params: { ...params, chunkId: queue[0].id }, query: { revision: revision + 1 }, status: 409,
  });
  // The plants share the approved impeller. Harbor City's spire is a generated part.
  const city = plant.code === 'HBC-001';
  const probe = city ? 'HC-L2-CROWN-SPIRE' : 'EQ-IMPELLER-200';
  let selected;
  const instances = new Set();
  const definitions = new Set();
  for (const descriptor of queue) {
    assert(!seen.has(descriptor.id), 'Repeated chunk descriptor');
    seen.add(descriptor.id);
    const chunk = await call('sceneChunk', {
      params: { ...params, chunkId: descriptor.id }, query: { revision },
    });
    assert.equal(chunk.plantId, plant.id);
    assert.equal(chunk.sceneRevision, revision);
    for (const part of chunk.instances) {
      definitions.add(part.definitionId);
      const definition = chunk.definitions[part.definitionId];
      if (definition.code !== probe) continue;
      selected ??= definition;
      assert.equal(definition.id, selected.id);
      instances.add(part.id);
    }
    queue.push(...chunk.children);
  }
  if (city) assert.equal(definitions.size, 216);
  if (plant.code === 'MNP-001') assert.equal(definitions.size, installations.length === 1 ? 246 : 275);
  assert(selected, 'Missing ' + probe);
  assert.equal(selected.geometry.type, city ? 'GENERATED' : 'MODEL_FILE');
  const definition = { id: selected.id };
  await call('definition', { params: definition });
  const occurrences = [];
  for (let page = 0; ; page++) {
    const { items, totalElements } = await call('occurrences', { params: definition, query: { page } });
    occurrences.push(...items);
    if (occurrences.length === totalElements) break;
    assert(items.length && occurrences.length < totalElements, 'Invalid occurrence pagination');
  }
  const sites = city ? [plant] : installations.filter(p => p.code !== 'HBC-001');
  assert.deepEqual(new Set(occurrences.map(item => item.plantId)), new Set(sites.map(p => p.id)));
  if (city) assert.equal(occurrences.length, 1);
  const local = occurrences.filter(item => item.plantId === plant.id);
  assert.equal(local.length, instances.size);
  assert.deepEqual(new Set(local.map(item => item.id)), instances);
  const part = { ...params, partId: local[0].id };
  assert.equal((await call('part', { params: part })).plantId, plant.id);
  assert.equal((await call('location', { params: part })).plantId, plant.id);
  if (!city) await call('model', { params: { assetId: selected.geometry.url.split('/').at(-1) } });

  for (const other of installations) {
    if (other.id === plant.id) continue;
    const id = other.id;
    await call('assembly', { params: { id, assemblyId: root.id }, status: 404 });
    await call('part', { params: { id, partId: part.partId }, status: 404 });
    await call('location', { params: { id, partId: part.partId }, status: 404 });
    await call('sceneChunk', {
      params: { id, chunkId: queue[0].id }, query: { revision: other.sceneRevision }, status: 404,
    });
  }
  return seen.size;
}

await call('csrf');
await call('login', { form: { username: process.env.E2E_USERNAME ?? 'viewer', password } });
const session = cookies.get('JSESSIONID');
assert(session, 'Login must issue a session cookie');
let chunks = 0;
let plants;
let failure;
try {
  await call('csrf');
  await call('currentUser');
  plants = await call('plants');
  const fixture = identifyFixture(plants);
  assert(['demo', 'station', 'nuclear'].includes(fixture), 'Expected a full installation');
  await call('categories');
  await call('materials');
  await call('definitions');
  for (const query of [{ size: 0 }, { size: 101 }, { page: -1 }, { q: 'a'.repeat(201) }]) {
    await call('definitions', { query, status: 400 });
  }
  for (const size of [1, 100]) {
    const page = await call('definitions', { query: { size } });
    assert.equal(page.size, size);
    assert.equal(page.items.length, Math.min(size, page.totalElements));
  }
  await call('plant', { params: { id: '00000000-0000-0000-0000-000000000000' }, status: 404 });
  for (const plant of plants) chunks += await facility(plant, plants);
} catch (error) {
  failure = error;
}
try {
  await call('logout', { status: 204 });
} catch (error) {
  if (failure) throw new AggregateError([failure, error], 'Station checks and logout failed');
  throw error;
}
if (failure) throw failure;
// Replay the authenticated cookie to verify server-side invalidation.
cookies.set('JSESSIONID', session);
// Use a known valid path and query for every protected GET after logout.
for (const [name, input] of protectedReads) {
  cookies.clear();
  cookies.set('JSESSIONID', session);
  const error = await call(name, { ...input, status: 401 });
  assert.equal(error.code, 'AUTHENTICATION_REQUIRED');
}
assert.equal(protectedReads.size, operations.size - 3);
assert.deepEqual(covered, new Set(operations.keys()), 'Unexercised OpenAPI operations');
console.log(`Validated ${covered.size} live operations, ${chunks} chunks, GLB delivery and 400/401/404/409 errors.`);
