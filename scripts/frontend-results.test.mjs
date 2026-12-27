import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import FrontendResults, { checkInventory } from './frontend-results.mjs';

test('require an exact inventory and one successful attempt for each frontend test', t => {
  const root = mkdtempSync(join(tmpdir(), 'frontend-results-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const reporter = new FrontendResults({ root });
  const dir = join(root, 'src', 'app');
  mkdirSync(dir, { recursive: true });
  assert.throws(() => checkInventory(root), /ENOENT/);
  reporter.onTestRunEnd([], [], 'passed');
  assert.throws(() => checkInventory(root), /No Angular tests/);
  const moduleId = join(dir, 'example.spec.ts');
  writeFileSync(moduleId, '');
  writeFileSync(join(dir, 'example.ts'), '');
  const first = { state: 'passed', retryIndex: 0 };
  const entry = (state, attempts) => ({ result: () => ({ state }), attempts: () => attempts });
  const clean = entry('passed', [first]);
  const suite = (...entries) => ({
    moduleId, state: () => 'passed', children: { allTests: () => entries.values() },
  });
  const ok = suite(clean, clean);
  for (const files of [[], [ok, ok], [suite()], [{ ...ok, state: () => 'failed' }],
    [suite(clean, entry('skipped', []))], [suite(entry('failed', [first]))],
    [suite(entry('passed', []))], [suite(entry('passed', [first, first]))],
    [suite(entry('passed', [{ ...first, state: 'failed' }]))],
    [suite(entry('passed', [{ ...first, retryIndex: 1 }]))]]) {
    reporter.onTestRunEnd(files, [], 'passed');
    assert.throws(() => checkInventory(root), /Missing/);
  }
  reporter.onTestRunEnd([ok], [], 'interrupted');
  assert.throws(() => checkInventory(root), /Incomplete/);
  reporter.onTestRunEnd([ok], [new Error()], 'passed');
  assert.throws(() => checkInventory(root), /Unhandled/);
  reporter.onTestRunEnd([ok], [], 'passed');
  assert.equal(checkInventory(root), 2);
  writeFileSync(join(dir, 'another.test.ts'), '');
  assert.throws(() => checkInventory(root), /Missing/);
});
