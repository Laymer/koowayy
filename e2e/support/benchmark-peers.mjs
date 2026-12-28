import { Worker } from 'node:worker_threads';

export function isSceneRequest(url) {
  return /^\/api\/v1\/(?:plants\/[^/]+\/scene(?:\/|$)|models\/)/.test(new URL(url).pathname);
}

export function peerCount({ BENCH_PEERS = '0', BENCH_FIXTURE }) {
  if (BENCH_PEERS === '0') return 0;
  if (BENCH_PEERS !== '19') throw new Error('Set BENCH_PEERS to 0 or 19');
  if (!['station', 'stress', 'stress-million'].includes(BENCH_FIXTURE))
    throw new Error('With peers, set BENCH_FIXTURE to station, stress or stress-million');
  return 19;
}

/** Keep form credentials in the Node client. Only the resulting cookies reach Chromium. */
export async function authenticate(request, form) {
  const action = form ? 'login' : 'logout';
  try {
    const csrf = await request.get('/api/v1/auth/csrf', { maxRedirects: 0 });
    const { token } = await csrf.json();
    if (csrf.status() !== 200 || !token) throw new Error();
    const response = await request.post('/api/v1/auth/' + action, {
      maxRedirects: 0,
      headers: { 'X-XSRF-TOKEN': token },
      form,
    });
    if (response.status() !== (form ? 200 : 204)) throw new Error();
  } catch {
    // Playwright's own errors can include the form or request cookie.
    throw new Error('Benchmark ' + action + ' failed');
  }
}

/** The worker owns all 19 cookie jars, decoding and timers throughout the browser runs. */
export async function withPeers(options, measure) {
  const { count, baseURL, username, password, fixture, plant } = options;
  if (count === 0) return { results: await measure() };
  const worker = new Worker(new URL('./benchmark-peer-worker.mjs', import.meta.url), {
    env: { KOOWAYY_VIEWER_USERNAME: username, KOOWAYY_VIEWER_PASSWORD: password },
    workerData: { count, baseURL, fixture, id: plant.id, revision: plant.sceneRevision },
  });
  const ready = Promise.withResolvers();
  const done = Promise.withResolvers();
  let summary;
  let failure = 'worker';
  worker.on('message', (message) => {
    if (message.ready) ready.resolve();
    if (message.summary) summary = message.summary;
    if (message.failure) failure = message.failure;
  });
  worker.on('error', () => {
    // Exit follows an uncaught error. Never print the worker's exception.
    summary = undefined;
  });
  worker.on('exit', (code) => {
    if (code === 0 && summary) done.resolve(summary);
    else done.reject(new Error('Benchmark peer ' + failure + ' failed'));
  });

  let results;
  try {
    await Promise.race([ready.promise, done.promise]);
    results = await Promise.race([measure(), done.promise]);
  } catch (error) {
    worker.postMessage('stop');
    await done.promise.catch(() => undefined);
    throw error;
  }
  worker.postMessage('stop');
  return { results, peers: await done.promise };
}
