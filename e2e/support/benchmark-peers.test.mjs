import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { request } from '@playwright/test';
import { seedUuid } from '../../scripts/fixture.mjs';
import { authenticate, isSceneRequest, peerCount, withPeers } from './benchmark-peers.mjs';

const username = 'mock-viewer';
const password = 'placeholder';
const id = 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36';

// Real HTTP and worker isolation, with synthetic sessions only. No browser or GPU needed.
async function fixture(t, name = 'station') {
  const [description, partCount] = {
    station: ['District heating transfer station', 10937],
    stress: ['DN100 valve stress fixture', 100000],
    'stress-million': ['DN100 valve million-part fixture', 1000000],
  }[name];
  const plant = { id, code: 'KDH-001', description, partCount, sceneRevision: 7 };
  const roots =
    name === 'stress-million'
      ? Array.from({ length: 100 }, (_, i) => {
          const code = 'TILE-' + String(i + 1).padStart(3, '0');
          return { code, id: seedUuid('assembly', code), descendantPartCount: 10000 };
        })
      : [{ descendantPartCount: partCount }];
  const peers = new Map();
  const closed = new Set();
  const faults = {};
  const root = { id: 'root', instanceCount: 0 };
  const detail = { id: 'detail', instanceCount: 1 };
  const server = createServer(async (req, res) => {
    const key = req.headers.cookie;
    const send = (data) => res.end(JSON.stringify(data));
    const fail = () => res.writeHead(401).end('private-response');
    const path = req.url.slice('/api/v1/'.length);
    if (path === 'auth/csrf') return send({ token: 'mock-token' });
    if (
      path.startsWith('auth/') &&
      req.method === 'POST' &&
      req.headers['x-xsrf-token'] !== 'mock-token'
    )
      return fail();
    if (path === 'auth/login') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      if (
        form.get('username') !== username ||
        form.get('password') !== password ||
        peers.size === faults.failAfter
      )
        return fail();
      const cookie = 'session=' + (peers.size + 1);
      peers.set(cookie, 0);
      res.setHeader('Set-Cookie', cookie + '; HttpOnly; Path=/');
      return send({ username });
    }
    if (!peers.has(key)) return fail();
    if (path === 'auth/me') return send({ username });
    if (path === 'auth/logout') {
      closed.add(key);
      if (faults.logout) return fail();
      return res.writeHead(204).end();
    }
    if (req.method !== 'GET') return fail();
    if (path === 'plants') return send([plant]);
    if (path === 'plants/' + id + '/assemblies') return send(roots);
    const scene = 'plants/' + id + '/scene';
    const identity = { plantId: id, sceneRevision: 7 };
    if (path === scene) return send({ ...identity, rootChunks: [root] });
    if (path === scene + '/chunks/root?revision=7')
      return send({ ...identity, chunk: root, instances: [], children: [detail] });
    if (path === scene + '/chunks/detail?revision=7') {
      peers.set(key, peers.get(key) + 1);
      if (faults.stale) identity.sceneRevision++;
      return send({ ...identity, chunk: detail, instances: [{}] });
    }
    fail();
  });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  const options = { baseURL, username, password, plant, fixture: name, count: 19 };
  return { options, peers, closed, faults };
}

test('the CDP workload includes single chunks, batches, manifests and model downloads', () => {
  const api = 'http://127.0.0.1/api/v1/';
  for (const path of [
    'plants/A/scene',
    'plants/A/scene/chunks?chunkId=B&chunkId=C',
    'plants/A/scene/chunks/B?revision=7',
    'models/impeller',
  ])
    assert(isSceneRequest(api + path));
  for (const path of ['plants', 'plants/A/parts/B', 'auth/me', 'other?search=/scene'])
    assert(!isSceneRequest(api + path));
});

test('peers require an explicit supported count and fixture', async () => {
  assert.equal(peerCount({}), 0);
  assert.equal(peerCount({ BENCH_PEERS: '0' }), 0);
  for (const value of ['1', '18', '20', '19.0', 'NaN', '']) {
    assert.throws(() => peerCount({ BENCH_PEERS: value, BENCH_FIXTURE: 'station' }), /BENCH_PEERS/);
  }
  assert.throws(() => peerCount({ BENCH_PEERS: '19', BENCH_FIXTURE: 'demo' }), /BENCH_FIXTURE/);
  for (const name of ['station', 'stress', 'stress-million'])
    assert.equal(peerCount({ BENCH_PEERS: '19', BENCH_FIXTURE: name }), 19);
  assert.deepEqual(await withPeers({ count: 0 }, async () => [1]), { results: [1] });
});

test('the setup client signs in and out with CSRF and sanitizes both failure paths', async (t) => {
  const { options, closed, faults } = await fixture(t);
  const api = await request.newContext({ baseURL: options.baseURL });
  t.after(() => api.dispose());
  await assert.rejects(
    authenticate(api, { username, password: 'wrong' }),
    new Error('Benchmark login failed'),
  );
  await authenticate(api, { username, password });
  const response = await api.get('/api/v1/auth/me');
  assert.deepEqual(await response.json(), { username });
  await authenticate(api);
  assert.equal(closed.size, 1);
  faults.logout = true;
  await assert.rejects(authenticate(api), new Error('Benchmark logout failed'));
});

test('all peers are warm before measurement and complete a separate timed detail visit', async (t) => {
  const { options, peers, closed } = await fixture(t, 'stress-million');
  const result = await withPeers(options, async () => {
    assert.equal(peers.size, 19);
    assert([...peers.values()].every((n) => n > 0));
    await sleep(2200);
    assert.equal(closed.size, 0);
    return [42];
  });
  assert.equal(closed.size, 19);
  assert.deepEqual(result.results, [42]);
  const report = result.peers;
  assert.equal(report.sessions, 19);
  assert.equal(report.visitsByPeer.length, 19);
  assert(report.visitsByPeer.every((n) => n > 0));
  assert.equal(
    report.visitsByPeer.reduce((a, b) => a + b),
    report.visits,
  );
  assert.equal(report.requests, report.visits * 5);
  assert(report.elapsedMs >= 2000);
  assert(report.visitMs.p95 >= report.detailMs.p95);
  assert(report.detailMs.p95 > 0);
  assert.doesNotMatch(
    JSON.stringify(report),
    /session=|placeholder|mock-|127\.0\.0\.1|private-response/,
  );
});

test('a failed login closes every earlier session before any measurement', async (t) => {
  const { options, faults, closed } = await fixture(t);
  faults.failAfter = 3;
  await assert.rejects(
    withPeers(options, assert.fail),
    new Error('Benchmark peer authentication failed'),
  );
  assert.equal(closed.size, 3);
});

test('a stale response stops a running measurement and logs everyone out', async (t) => {
  const { options, faults, closed } = await fixture(t, 'stress');
  await assert.rejects(
    withPeers(options, () => {
      faults.stale = true;
      return new Promise(() => {});
    }),
    new Error('Benchmark peer navigation failed'),
  );
  assert.equal(closed.size, 19);
});

for (const reason of ['browser', 'sample count', 'logout']) {
  test('closes all sessions and rejects a ' + reason + ' failure', async (t) => {
    const { options, faults, closed } = await fixture(t);
    const browserError = new Error('Missing frames');
    const failure =
      reason === 'browser' ? browserError : new Error('Benchmark peer ' + reason + ' failed');
    await assert.rejects(
      withPeers(options, async () => {
        if (reason === 'browser') throw browserError;
        if (reason === 'logout') faults.logout = true;
      }),
      failure,
    );
    assert.equal(closed.size, 19);
  });
}
