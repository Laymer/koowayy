import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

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
  if (response.ok) covered.add(name);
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

async function station() {
  await call('currentUser');
  const [plant] = await call('plants');
  assert(plant, 'Expected an installed station');
  const params = { id: plant.id };
  await call('plant', { params });
  const [root] = await call('assemblies', { params });
  await call('assembly', { params: { ...params, assemblyId: root.id } });
  await call('assemblies', { params, query: { parentId: root.id } });
  await call('categories');
  await call('materials');
  await call('definitions');

  const scene = await call('scene', { params });
  const queue = [...scene.rootChunks];
  const seen = new Set();
  const revision = scene.sceneRevision;
  await call('sceneChunk', {
    params: { ...params, chunkId: queue[0].id }, query: { revision: revision + 1 }, status: 409,
  });
  let model;
  for (const descriptor of queue) {
    assert(!seen.has(descriptor.id), 'Repeated chunk descriptor');
    seen.add(descriptor.id);
    const chunk = await call('sceneChunk', {
      params: { ...params, chunkId: descriptor.id }, query: { revision },
    });
    model ??= Object.values(chunk.definitions).find(item => item.geometry.type === 'MODEL_FILE');
    queue.push(...chunk.children);
  }
  assert(model, 'Expected the station fixture with a model-file definition');
  const definition = { id: model.id };
  await call('definition', { params: definition });
  const page = await call('occurrences', { params: definition });
  const occurrence = page.items.find(item => item.plantId === plant.id);
  assert(occurrence, 'Expected a model occurrence in the station');
  const part = { ...params, partId: occurrence.id };
  await call('part', { params: part });
  await call('location', { params: part });
  await call('model', { params: { assetId: model.geometry.url.split('/').at(-1) } });
  return seen.size;
}

await call('csrf');
await call('login', { form: { username: process.env.E2E_USERNAME ?? 'viewer', password } });
const session = cookies.get('JSESSIONID');
assert(session, 'Login must issue a session cookie');
let chunks;
let failure;
try {
  await call('csrf');
  chunks = await station();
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
await call('currentUser', { status: 401 });
assert.deepEqual(covered, new Set(operations.keys()), 'Unexercised OpenAPI operations');
console.log(`Validated ${covered.size} live operations, ${chunks} chunks, GLB delivery and 401/409 errors.`);
