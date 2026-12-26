import test from 'node:test';
import assert from 'node:assert/strict';
import BrowserResults from './browser-results.cjs';

test('require one successful first attempt for every expected browser check', async () => {
  const ok = { status: 'passed', retry: 0 };
  const clean = { expectedStatus: 'passed', results: [ok] };
  const reporter = new BrowserResults();
  for (const tests of [[], [clean, { ...clean, results: [] }],
    [{ ...clean, results: [ok, ok] }], [{ ...clean, results: [{ ...ok, retry: 1 }] }],
    [{ ...clean, results: [{ status: 'skipped' }] }],
    [{ expectedStatus: 'failed', results: [{ status: 'failed' }] }]]) {
    reporter.onBegin({}, { allTests: () => tests });
    assert.deepEqual(await reporter.onEnd(ok), { status: 'failed' });
  }
  reporter.onBegin({}, { allTests: () => [clean] });
  assert.deepEqual(await reporter.onEnd({ status: 'interrupted' }), { status: 'failed' });
  assert.equal(await reporter.onEnd(ok), undefined);
});
