import assert from 'node:assert/strict';
import test from 'node:test';
import { inspect } from 'node:util';
import { privateStep } from './diagnostics.mjs';

test('private operations expose only the phase name on failure', async () => {
  const marker = 'synthetic-private-value';
  const failure = new Error(marker, { cause: new Error(marker) });
  failure.headers = { cookie: marker };
  await assert.rejects(privateStep('Restore session', async () => { throw failure; }), error => {
    assert.equal(error.message, 'Restore session failed');
    assert(!inspect(error).includes(marker));
    assert(!error.stack.includes(marker));
    assert(!error.cause);
    return true;
  });
  assert.equal(await privateStep('Restore session', async () => 401), 401);
});
