// Keep the source session in memory through a real backup and a fresh restore.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { request } from '@playwright/test';
import { privateStep } from '../scripts/qa/diagnostics.mjs';

const [archive, destination, port] = process.argv.slice(2);
const { KOOWAYY_CLUSTER: source, KOOWAYY_PORT: sourcePort, KOOWAYY_VIEWER_PASSWORD: password } = process.env;
assert(isAbsolute(archive) && password);
assert.notEqual(destination, source);
assert.notEqual(port, sourcePort);
assert.equal(process.env.QA_DISPOSABLE, source);
for (const [cluster, hostPort] of [[source, sourcePort], [destination, port]]) {
  assert.match(cluster, /^kw-qa-[a-z0-9-]+$/);
  assert.match(hostPort, /^[1-9]\d{3,4}$/);
  const mapped = execFileSync('docker', ['port', cluster + '-control-plane', '30950/tcp'], { encoding: 'utf8' });
  assert.equal(mapped.trim(), '127.0.0.1:' + hostPort);
}

function ha(target, ...args) {
  const env = target ? { ...process.env, KOOWAYY_CLUSTER: destination, KOOWAYY_PORT: port } : process.env;
  execFileSync('scripts/ha.sh', args, { env, stdio: 'inherit' });
}

ha(false, 'status');
ha(true, 'status');
const baseURL = 'http://127.0.0.1:' + sourcePort;
const client = await request.newContext({ baseURL, maxRedirects: 0 });
const me = '/api/v1/auth/me';
async function submit(action, form) {
  const csrf = await client.get('/api/v1/auth/csrf');
  assert.equal(csrf.status(), 200);
  const { token } = await csrf.json();
  const result = await client.post('/api/v1/auth/' + action, { headers: { 'X-XSRF-TOKEN': token }, form });
  assert([200, 204].includes(result.status()), action + ' failed');
}

try {
  await privateStep('Source sign-in', () => submit('login', { username: 'viewer', password }));
  try {
    assert.equal(await privateStep('Pre-backup request', async () => (await client.get(me)).status()), 200);
    ha(false, 'backup', archive);
    ha(true, 'restore', archive);
    await privateStep('Verify pre-backup session on source and destination', async () => {
      const storageState = await client.storageState();
      assert(storageState.cookies.some(c => c.name === 'JSESSIONID' && c.value));
      const previous = await request.newContext({ storageState, maxRedirects: 0 });
      try {
        assert.equal((await previous.get(baseURL + me)).status(), 200);
        assert.equal((await previous.get('http://127.0.0.1:' + port + me)).status(), 401);
        console.log('Pre-backup session accepted on source and rejected after restore');
      } finally {
        await previous.dispose();
      }
    });
  } finally {
    await privateStep('Source sign-out', () => submit('logout', {}));
  }
} finally {
  await privateStep('Dispose source client', () => client.dispose());
}
