// Compare a deployment with a loopback server returning the same number of bytes.
// Usage: BENCH_PLANT=MNP-001 E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... node request-limits.mjs
// See frontend/docs/performance.md for the meaning of the results.
import { once } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { Worker } from 'node:worker_threads';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { readOrigin } from './support/origin.mjs';

const { E2E_PASSWORD: password, ...environment } = process.env;
if (!password) throw new Error('Set E2E_PASSWORD');
const origin = readOrigin(environment);
const username = environment.E2E_USERNAME ?? 'viewer';
const WARM_UP = 100;
const SAMPLES = 300;
const CONNECTIONS = 32;
const LOAD_MS = 700;

const cookies = new Map();
const agents = [];
const openConnections = (address, maxSockets) => {
  const { Agent } = address.startsWith('https') ? https : http;
  const agent = new Agent({ keepAlive: true, maxSockets });
  agents.push(agent);
  return agent;
};

/** Returns the content as it was sent, and the time from the request until its last byte. */
function send(agent, address, { method = 'GET', headers = {}, content } = {}) {
  const { request } = address.startsWith('https') ? https : http;
  const application = new URL(address).origin === origin;
  const auth = application ? { Cookie: [...cookies].map((pair) => pair.join('=')).join('; ') } : {};
  return new Promise((resolve, reject) => {
    const start = performance.now();
    request(
      address,
      { agent, method, headers: { 'Accept-Encoding': 'gzip, br', ...auth, ...headers } },
      (response) => {
        const parts = [];
        response.on('error', reject);
        response.on('data', (part) => parts.push(part));
        response.on('end', () => {
          const time = performance.now() - start;
          for (const line of application ? (response.headers['set-cookie'] ?? []) : []) {
            const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
            if (value) cookies.set(name, value);
            else cookies.delete(name);
          }
          if (response.statusCode >= 300) {
            reject(new Error(`${new URL(address).pathname} returned ${response.statusCode}`));
          }
          const { 'content-encoding': encoding } = response.headers;
          resolve({ time, encoding, content: Buffer.concat(parts) });
        });
      },
    )
      .on('error', reject)
      .end(content);
  });
}

const single = openConnections(origin, 1);
async function read(path) {
  const { encoding, content } = await send(single, origin + path);
  const expand = { gzip: gunzipSync, br: brotliDecompressSync }[encoding];
  return (expand ? expand(content) : content).toString();
}
const api = async (path) => JSON.parse(await read(`/api/v1${path}`));

async function signIn() {
  const { token } = await api('/auth/csrf');
  await send(single, `${origin}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'X-XSRF-TOKEN': token, 'Content-Type': 'application/x-www-form-urlencoded' },
    content: new URLSearchParams({ username, password }).toString(),
  });
}

/** The addresses that the viewer uses, with the largest chunk of the facility. */
async function addresses() {
  const page = await read('/');
  const files = [...page.matchAll(/(?:src|href)="([\w-]+\.js)"/g)].map(([, file]) => `/${file}`);
  const program = files.find((file) => file.startsWith('/main'));
  const sizes = await Promise.all(files.map(async (file) => (await read(file)).length));
  const library = files[sizes.indexOf(Math.max(...sizes))];

  const plants = await api('/plants');
  const code = environment.BENCH_PLANT;
  const plant = code ? plants.find((p) => p.code === code) : plants.length === 1 && plants[0];
  if (!plant) throw new Error('Set BENCH_PLANT to an installed plant code');
  const facility = `/plants/${plant.id}`;
  const scene = await api(`${facility}/scene`);
  const chunkPath = ({ id }) => `${facility}/scene/chunks/${id}?revision=${scene.sceneRevision}`;
  let largest = scene.rootChunks[0];
  let parts = [];
  let model = null;
  const chunks = [...scene.rootChunks];
  for (const chunk of chunks) {
    const content = await api(chunkPath(chunk));
    chunks.push(...content.children);
    model ??= /\/models\/[\w-]+/.exec(JSON.stringify(content.definitions))?.[0];
    if (content.instances.length > parts.length) [largest, parts] = [chunk, content.instances];
  }
  const [root] = await api(`${facility}/assemblies`);
  const [part] = parts;
  console.log(`${plant.code}, ${plant.partCount} parts, ${chunks.length} chunks`);
  return {
    Page: '/',
    'Main program': program,
    'Three.js': library,
    'Signed-in user, without database': '/api/v1/auth/me',
    Facilities: '/api/v1/plants',
    'One facility': `/api/v1${facility}`,
    'Scene manifest': `/api/v1${facility}/scene`,
    'Largest chunk': `/api/v1${chunkPath(largest)}`,
    ...(model && { '3D model': `/api/v1${model}` }),
    'Assemblies, first level': `/api/v1${facility}/assemblies`,
    'Assemblies, second level': `/api/v1${facility}/assemblies?parentId=${root.id}`,
    'One part': `/api/v1${facility}/parts/${part.id}`,
    'Location of a part': `/api/v1${facility}/parts/${part.id}/location`,
    Categories: '/api/v1/catalogue/categories',
    Materials: '/api/v1/catalogue/materials',
    'Component list': '/api/v1/catalogue/definitions?page=0&size=25',
    Occurrences: `/api/v1/catalogue/definitions/${part.definitionId}/instances?page=0&size=25`,
  };
}

const rank = (values, share) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * share) - 1];

/** Requests per second when all connections ask again as soon as they have an answer. */
async function throughput(agent, address) {
  let answers = 0;
  const start = performance.now();
  const end = start + LOAD_MS;
  await Promise.all(
    Array.from({ length: CONNECTIONS }, async () => {
      while (performance.now() < end) {
        await send(agent, address);
        answers++;
      }
    }),
  );
  return Math.round((answers * 1000) / (performance.now() - start));
}

const worker = new Worker(new URL('./support/bare-server.mjs', import.meta.url), { env: {} });
let signedIn = false;
try {
  const [port] = await once(worker, 'message');
  const bare = `http://127.0.0.1:${port}/`;
  const bareSingle = openConnections(bare, 1);
  const many = openConnections(origin, CONNECTIONS);
  const manyBare = openConnections(bare, CONNECTIONS);
  await signIn();
  signedIn = true;
  const results = {};
  for (const [name, path] of Object.entries(await addresses())) {
    const { length } = (await send(single, origin + path)).content;
    const now = [];
    const lowest = [];
    // Taking turns gives both servers the same conditions.
    for (let i = 0; i < WARM_UP + SAMPLES; i++) {
      now.push((await send(single, origin + path)).time);
      lowest.push((await send(bareSingle, bare + length)).time);
    }
    now.splice(0, WARM_UP);
    lowest.splice(0, WARM_UP);
    results[name] = {
      bytes: length,
      'median ms': Number(rank(now, 0.5).toFixed(2)),
      'p95 ms': Number(rank(now, 0.95).toFixed(2)),
      'loopback median ms': Number(rank(lowest, 0.5).toFixed(2)),
      'requests per second': await throughput(many, origin + path),
      'loopback per second': await throughput(manyBare, bare + length),
    };
  }
  console.table(results);
} finally {
  try {
    if (signedIn) {
      const { token } = await api('/auth/csrf');
      await send(single, origin + '/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'X-XSRF-TOKEN': token },
      });
    }
  } finally {
    await worker.terminate();
    for (const agent of agents) agent.destroy();
  }
}
