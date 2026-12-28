import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { gunzipSync } from 'node:zlib';

export async function login(origin, timeout = 60000) {
  const password = process.env.KOOWAYY_VIEWER_PASSWORD;
  const username = process.env.KOOWAYY_VIEWER_USERNAME ?? 'viewer';
  assert(password, 'Set KOOWAYY_VIEWER_PASSWORD');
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
    const options = { method: token ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(timeout) };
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
    const decoding = performance.now();
    const decoded = encoding === 'gzip' ? gunzipSync(wire) : wire;
    const data = decoded.length ? JSON.parse(decoded) : null;
    const decodeMs = performance.now() - decoding;
    return {
      data,
      sample: { ms, decodeMs, encoding, wireBytes: wire.length, decodedBytes: decoded.length },
    };
  }

  async function csrf() {
    const { data } = await request('auth/csrf');
    assert(data.token, 'Missing CSRF token');
    return data.token;
  }

  await request('auth/login', await csrf(), new URLSearchParams({ username, password }).toString());
  return { request, logout: async () => request('auth/logout', await csrf()) };
}

export function distribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  const round = x => Number(x.toFixed(3));
  return {
    mean: round(values.reduce((sum, value) => sum + value, 0) / n),
    median: round((sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2),
    p95: round(sorted[Math.ceil(n * 0.95) - 1]),
    max: round(sorted[n - 1]),
  };
}

export function summarize(samples) {
  if (!samples.length) return null;
  return {
    requests: samples.length,
    gzipResponses: samples.filter(s => s.encoding === 'gzip').length,
    ms: distribution(samples.map(s => s.ms)),
    decodeMs: distribution(samples.map(s => s.decodeMs)),
    wireBytes: distribution(samples.map(s => s.wireBytes)),
    decodedBytes: distribution(samples.map(s => s.decodedBytes)),
  };
}
