import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { distribution, login, summarize } from './benchmark-client.mjs';

test('summaries separate transport latency and client decoding', () => {
  assert.equal(summarize([]), null);
  assert.deepEqual(distribution([4, 1, 2, 1]), { mean: 2, median: 1.5, p95: 4, max: 4 });
  assert.equal(distribution(Array.from({ length: 20 }, (_, i) => i + 1)).p95, 19);
});

test('each viewer has an isolated session and measures encoded bytes', async t => {
  const prior = process.env.KOOWAYY_VIEWER_PASSWORD;
  process.env.KOOWAYY_VIEWER_PASSWORD = 'placeholder';
  t.after(() => {
    if (prior === undefined) delete process.env.KOOWAYY_VIEWER_PASSWORD;
    else process.env.KOOWAYY_VIEWER_PASSWORD = prior;
  });
  await assert.rejects(login(new URL('http://example.invalid')), /HTTPS/);
  const bytes = gzipSync('{"value":7}');
  let viewers = 0;
  const closed = [];
  const server = createServer((req, res) => {
    switch (req.url) {
      case '/api/v1/auth/csrf':
        return res.end('{"token":"test"}');
      case '/api/v1/auth/login':
        res.setHeader('Set-Cookie', 'viewer=' + ++viewers + '; HttpOnly');
        return res.end('{}');
      case '/api/v1/chunk':
        res.setHeader('Content-Encoding', 'gzip');
        return res.end(bytes);
      case '/actuator/metrics/test':
        return res.end(JSON.stringify(req.headers.cookie));
      case '/api/v1/auth/logout':
        closed.push(req.headers.cookie);
        res.setHeader('Set-Cookie', 'viewer=; Max-Age=0');
        res.writeHead(204);
        return res.end();
      default:
        res.writeHead(401);
        res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = new URL('http://127.0.0.1:' + server.address().port);
  const a = await login(origin);
  const b = await login(origin);
  assert.equal((await a.request('/actuator/metrics/test')).data, 'viewer=1');
  const { data, sample } = await b.request('chunk');
  assert.deepEqual(data, { value: 7 });
  const result = summarize([sample]);
  assert.equal(result.gzipResponses, 1);
  assert.equal(result.wireBytes.mean, bytes.length);
  assert.equal(result.decodedBytes.mean, 11);
  assert(result.decodeMs.mean >= 0);
  await assert.rejects(b.request('missing'), /401/);
  await b.logout();
  await a.logout();
  assert.deepEqual(closed, ['viewer=2', 'viewer=1']);
});
