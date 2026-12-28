// Destructive drills restricted to an explicitly named, disposable kind installation.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { openViewer } from '../../e2e/ha-session.mjs';
import { login } from '../benchmark-client.mjs';
import { verifyFixture } from '../fixture.mjs';

const cluster = process.env.KOOWAYY_CLUSTER;
const port = process.env.KOOWAYY_PORT;
assert.match(cluster, /^kw-qa-[a-z0-9-]+$/);
assert.match(port, /^[1-9]\d{3,4}$/);
assert.equal(process.env.QA_DISPOSABLE, cluster, 'Identify the disposable cluster explicitly');
const url = new URL('http://127.0.0.1:' + port);
const smoke = process.argv[2] === 'smoke';
const drillOnly = ['worker', 'quorum'].includes(process.argv[2]);
assert(smoke || drillOnly || process.argv[2] === 'full');
const dir = await mkdtemp(join(tmpdir(), 'koowayy-qa-'));
const config = join(dir, 'config');
const run = async (command, args, timeout = 12000) =>
  (await promisify(execFile)(command, args, { timeout, maxBuffer: 8 << 20 })).stdout.trim();
const k = (...args) => run('kubectl', ['--kubeconfig', config, '--context', 'kind-' + cluster,
  '-n', 'koowayy', '--request-timeout=8s', ...args]);
const get = async (...resource) => JSON.parse(await k('get', ...resource, '-o', 'json'));
const database = () => get('cluster.postgresql.cnpg.io', 'koowayy');
const pods = async label => (await get('pods', '-l', label)).items;
const query = (pod, sql) => k('exec', pod, '-c', 'postgres', '--', 'psql', '-XqAt',
  '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'koowayy', '-c', sql);
const appLabel = 'app.kubernetes.io/name=koowayy';
const dbLabel = 'cnpg.io/cluster=koowayy';
const ready = p => !p.metadata.deletionTimestamp &&
  p.status.conditions?.some(c => c.type === 'Ready' && c.status === 'True');
const sessions = [];
let viewer;
const ledger = 'qa_' + randomUUID().replaceAll('-', '');
const acknowledged = new Set();

// A restarting container may report Ready before the Service has updated its
// backends. Wait for Kubernetes to count it as available (minReadySeconds),
// and for the exact three worker pods to be reachable via the Service.
async function routed(apps) {
  const [deployment, slices, gateway] = await Promise.all([
    get('deployment', 'koowayy'),
    get('endpointslices', '-l', 'kubernetes.io/service-name=koowayy'),
    get('endpointslices', '-l', 'kubernetes.io/service-name=gateway'),
  ]);
  const targets = group => group.items.flatMap(slice => slice.endpoints)
    .filter(endpoint => endpoint.conditions.ready && !endpoint.conditions.terminating)
    .map(endpoint => endpoint.targetRef.uid);
  const serving = targets(slices);
  return deployment.status.availableReplicas === 3 && targets(gateway).length === 1 &&
    serving.length === 3 && apps.every(app => serving.includes(app.metadata.uid));
}

async function healthy() {
  const end = performance.now() + 240000;
  do {
    const [apps, db, state] = await Promise.all([pods(appLabel), pods(dbLabel), database()]);
    if ([apps, db].every(group => group.length === 3 && group.every(ready) &&
        new Set(group.map(p => p.spec.nodeName)).size === 3) && state.status.readyInstances === 3 &&
        await routed(apps)) {
      const primary = state.status.currentPrimary;
      const leader = db.find(p => p.metadata.name === primary);
      if (leader && await query(primary, "SELECT count(*) FROM pg_stat_replication WHERE state='streaming'") === '2') {
        const sync = state.spec.postgresql.synchronous;
        assert(sync.number === 1 && sync.method === 'any' && sync.dataDurability === 'required' && sync.failoverQuorum);
        return { apps, db, primary, worker: leader.spec.nodeName };
      }
    }
    await sleep(2000);
  } while (performance.now() < end);
  throw new Error('Replicas did not converge on three separate workers');
}

async function writeMarker(primary) {
  const id = randomUUID();
  // Only successful COMMIT responses enter the external ledger.
  await query(primary, 'BEGIN; SET LOCAL ROLE ' + ledger + '; INSERT INTO ' +
    ledger + ".ack VALUES ('" + id + "'); COMMIT");
  acknowledged.add(id);
}

// Keep issuing uniquely identified writes during the disruption. An uncertain
// COMMIT is never retried. Recheck every positive acknowledgement after rejoin.
async function monitor(signal, samples) {
  while (!signal.aborted) {
    const state = await database();
    const primary = state.status.currentPrimary;
    if (primary) {
      samples.attempts++;
      try {
        await writeMarker(primary);
        samples.committed++;
      } catch (error) {
        // Only election or transport failures can leave a write uncertain.
        // Unexpected SQL errors must fail the drill even if later writes work.
        const message = error.stderr ?? '';
        const disconnected = /^error: (cannot exec into a container|unable to upgrade connection|error dialing backend|.*connection (refused|reset)|.*[Tt]imeout|.*context deadline exceeded|.*no route to host)|^Error from server \((NotFound|BadRequest|ServiceUnavailable|InternalError|Timeout)\)|exit code (137|143)/m;
        const election = /read-only transaction|connection unexpectedly|terminating connection due to administrator command|database system is (starting|shutting)|psql: error: connection to server .*failed/;
        if (!error.killed && !disconnected.test(message) && !election.test(message)) throw error;
        samples.uncertain++;
      }
    }
    await sleep(500);
  }
}

async function verifyLedger({ primary, db }) {
  const writers = await Promise.all(db.map(async p => {
    const name = p.metadata.name;
    return await query(name, "SELECT NOT pg_is_in_recovery() AND current_setting('transaction_read_only')='off'") === 't'
      ? name : null;
  }));
  assert.deepEqual(writers.filter(Boolean), [primary]);
  const recovered = new Set((await query(primary, 'SELECT id FROM ' + ledger + '.ack')).split('\n'));
  for (const id of acknowledged) assert(recovered.has(id), 'Lost acknowledged transaction');
}

// Include browser and HTTP sessions in the same barrier. Never reauthenticate a lost session.
async function probe() {
  const statuses = await Promise.all([viewer.probe(), ...sessions.map(async ({ request }) => {
    try {
      const { data } = await request('plants');
      verifyFixture(data, process.env.KOOWAYY_FIXTURE);
      return 200;
    } catch (error) {
      const unavailable = /returned HTTP (502|503|504)$/.exec(error.message);
      if (unavailable) return Number(unavailable[1]);
      if (['ECONNRESET', 'ECONNREFUSED', 'ABORT_ERR', 'ETIMEDOUT', 'EPIPE'].includes(error.code)) return 0;
      throw error;
    }
  })]);
  assert(statuses.every(status => [0, 200, 502, 503, 504].includes(status)), 'Session or application error');
  const failures = statuses.filter(status => status !== 200);
  if (failures.length && failures.length < 20) {
    console.log(JSON.stringify({ browser: statuses[0], failures }));
  }
  return failures.length;
}

async function workerCommand(node, action) {
  assert([cluster + '-worker', cluster + '-worker2', cluster + '-worker3'].includes(node));
  assert.equal(await run('docker', ['inspect', '-f',
    '{{index .Config.Labels "io.x-k8s.kind.cluster"}}', node]), cluster);
  if (action === 'start' || action === 'unpause') {
    const status = await run('docker', ['inspect', '-f', '{{.State.Status}}', node]);
    if (status === 'running') return;
  }
  return run('docker', [action, node]);
}

async function drill(fault, round) {
  const { primary, apps, db, worker } = await healthy();
  const limit = fault === 'app' ? 5000 : 60000;
  assert.equal(await probe(), 0);
  await writeMarker(primary);
  const target = fault === 'app' ? apps[round % 3].metadata.name : primary;
  const paused = [];
  let stopped = false;
  let errors = 0;
  let promotionMs;
  let passes = 0;
  let recoveredAt = 0;
  const start = performance.now();
  let resume = start;
  const controller = new AbortController();
  const samples = { attempts: 0, committed: 0, uncertain: 0 };
  const writes = fault === 'quorum' ? null : monitor(controller.signal, samples).catch(e => e);
  try {
    if (fault === 'worker') {
      stopped = true;
      await workerCommand(worker, 'kill');
    } else if (fault === 'quorum') {
      for (const p of db) if (p.metadata.name !== primary) {
        paused.push(p.spec.nodeName);
        await workerCommand(p.spec.nodeName, 'pause');
      }
      // Observe the server waiting for synchronous replication. An arbitrary
      // kubectl failure is never proof of a blocked commit.
      const disconnected = performance.now() + 90000;
      while (await query(primary, 'SELECT session_private.quorum_ready()') !== 'f') {
        assert(performance.now() < disconnected, 'Synchronous standbys still visible');
        await sleep(500);
      }
      const waiting = writeMarker(primary).then(() => 'ack', () => 'error');
      const watch = performance.now() + 4000;
      while (await query(primary, "SELECT count(*) FROM pg_stat_activity WHERE wait_event='SyncRep' AND query LIKE '%" +
        ledger + ".ack%'") === '0') {
        assert(performance.now() < watch, 'Did not observe blocked COMMIT');
        await sleep(150);
      }
      assert.equal(await probe(), 20, 'Protected request succeeded without quorum');
      assert.equal(await Promise.race([waiting, sleep(300, 'blocked')]), 'blocked');
      for (const node of [...paused]) {
        await workerCommand(node, 'unpause');
        paused.splice(paused.indexOf(node), 1);
      }
      resume = performance.now();
      assert.equal(await waiting, 'ack', 'Blocked COMMIT did not complete after quorum returned');
    } else {
      await k('delete', 'pod', target, '--wait=false', '--grace-period=1');
    }
    let promoted = fault === 'quorum';
    while (performance.now() - resume < limit + 5000) {
      const failed = await probe();
      errors += failed;
      if (fault === 'app' && !promoted) {
        const slices = await get('endpointslices', '-l', 'kubernetes.io/service-name=koowayy');
        promoted = slices.items.length > 0 && !slices.items.some(slice =>
          slice.endpoints.some(e => e.targetRef?.name === target && e.conditions.ready));
      } else if (!promoted) {
        const state = await database();
        promoted = !!state.status.currentPrimary && state.status.currentPrimary !== primary;
        if (promoted) promotionMs = performance.now() - start;
      }
      if (!failed && promoted) {
        if (passes++ === 0) recoveredAt = performance.now() - resume;
        if (passes >= 3) break;
      } else passes = 0;
      await sleep(150);
    }
  } finally {
    controller.abort();
    const cleanup = await Promise.allSettled([
      ...(stopped ? [workerCommand(worker, 'start')] : []),
      ...paused.map(node => workerCommand(node, 'unpause')),
    ]);
    const error = await writes;
    if (error) throw error;
    for (const result of cleanup) if (result.status === 'rejected') throw result.reason;
  }
  console.log(JSON.stringify({ fault, round, errors, passes, promotionMs, recoveredAt, limit, samples }));
  assert(passes >= 3 && recoveredAt <= limit, fault + ' exceeded recovery budget');
  if (writes) {
    assert(samples.attempts > 0 && samples.attempts === samples.committed + samples.uncertain);
    assert(samples.committed > 0, 'No successful monitoring write during drill');
  }
  const after = await healthy();
  if (fault === 'app') assert(!after.apps.some(p => p.metadata.name === target));
  if (fault === 'worker' || fault === 'primary') assert.notEqual(after.primary, primary);
  await writeMarker(after.primary);
  await verifyLedger(after);
  await viewer.check();
  // Verify a complete authenticated round following replica rejoin.
  assert.equal(await probe(), 0, 'Session error after rejoin');
}

let created = false;
try {
  await writeFile(config, await run('kind', ['get', 'kubeconfig', '--name', cluster]) + '\n', { mode: 0o600 });
  const mapping = await run('docker', ['port', cluster + '-control-plane', '30950/tcp']);
  assert.equal(mapping, '127.0.0.1:' + port);
  const marker = await get('configmap', 'ha-installation');
  assert.equal(marker.data.origin, '127.0.0.1:' + port);
  const { primary } = await healthy();
  await query(primary, 'CREATE ROLE ' + ledger + ' NOLOGIN; CREATE SCHEMA ' + ledger +
    ' AUTHORIZATION ' + ledger + '; SET ROLE ' + ledger + '; CREATE TABLE ' + ledger + '.ack(id uuid PRIMARY KEY)');
  created = true;
  for (let i = 0; i < 19; i++) sessions.push(await login(url, 1800));
  const { data } = await sessions[0].request('plants');
  verifyFixture(data, process.env.KOOWAYY_FIXTURE);
  viewer = await openViewer(url, data.find(p => p.code === 'MNP-001') ?? data[0]);
  for (let round = 0; round < (smoke || drillOnly ? 1 : 3); round++) {
    for (const fault of (drillOnly ? [process.argv[2]] : smoke ? ['app', 'primary'] : ['app', 'primary', 'worker', 'quorum'])) {
      await drill(fault, round);
    }
  }
  console.log(JSON.stringify({ acknowledged: acknowledged.size, lost: 0, viewers: 20 }));
} finally {
  try {
    await viewer?.close();
    await Promise.allSettled(sessions.map(s => s.logout()));
    if (created) await query((await database()).status.currentPrimary,
      'DROP SCHEMA ' + ledger + ' CASCADE; DROP ROLE ' + ledger);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
