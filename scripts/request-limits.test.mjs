import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Worker } from 'node:worker_threads';

test('loopback benchmark rejects credentials and invalid sizes without losing the worker', async t => {
  const worker = new Worker(new URL('../e2e/support/bare-server.mjs', import.meta.url), { env: {} });
  t.after(() => worker.terminate());
  const [port] = await once(worker, 'message');
  const get = (path, headers) => fetch('http://127.0.0.1:' + port + '/' + path, { headers });
  for (const path of ['', 'NaN', '-1', 'Infinity', '1.5', '16777217']) {
    assert.equal((await get(path)).status, 400);
  }
  for (const headers of [{ cookie: 'test=1' }, { authorization: 'test' }]) {
    assert.equal((await get('1', headers)).status, 400);
  }
  for (const size of [600, 7, 0, 2048]) {
    const response = await get(size);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'x'.repeat(size));
  }
});
