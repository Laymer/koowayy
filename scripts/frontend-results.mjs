// Vitest's JSON reporter records the final outcome but omits earlier attempts.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const report = 'coverage/test-inventory.json';

export default class FrontendResults {
  constructor({ root = process.cwd() } = {}) {
    this.root = root;
  }

  onTestRunEnd(modules, errors, reason) {
    const files = modules.map(module => {
      const tests = [...module.children.allTests()];
      const passed = tests.filter(test => {
        const attempts = test.attempts();
        return test.result().state === 'passed' && attempts.length === 1 &&
          attempts[0].state === 'passed' && attempts[0].retryIndex === 0;
      });
      return {
        name: relative(this.root, module.moduleId),
        status: module.state(), count: tests.length, passed: passed.length,
      };
    });
    mkdirSync(join(this.root, 'coverage'), { recursive: true });
    writeFileSync(join(this.root, report), JSON.stringify({ reason, errors: errors.length, files }));
  }
}

export function checkInventory(root) {
  const { reason, errors, files } = JSON.parse(readFileSync(join(root, report)));
  assert.equal(reason, 'passed', 'Incomplete Vitest run');
  assert.equal(errors, 0, 'Unhandled Vitest errors');
  const expected = readdirSync(join(root, 'src'), { recursive: true })
    .filter(p => /\.(spec|test)\.ts$/.test(p)).map(p => join('src', p));
  assert(expected.length, 'No Angular tests found');
  assert.deepEqual(files.map(f => f.name).sort(), expected.sort(), 'Missing or duplicate test files');
  let total = 0;
  for (const { name, status, count, passed } of files) {
    assert(status === 'passed' && Number.isSafeInteger(count) && count > 0 && passed === count,
      `Missing, skipped, retried or failed tests in ${name} (${passed}/${count})`);
    total += count;
  }
  console.log(`Verified ${total} frontend tests in ${files.length} files`);
  return total;
}

if (import.meta.main) checkInventory(process.cwd());
