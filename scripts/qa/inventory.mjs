import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const markdown = readFileSync(resolve(root, 'QA_TEST_PLAN.md'), 'utf8');
const inventory = markdown.split('\n').filter(line => line.startsWith('| QA-')).map(line => {
  const values = line.split('|').slice(1, -1).map(value => value.trim());
  assert.equal(values.length, 5);
  const [id, risk, group, procedure, source] = values;
  assert.match(risk, /^(Critical|High|Medium)$/);
  assert.match(group, /^(deploy|fast|contract|manual|security|hardware|load|ha)$/);
  assert(procedure && source && !source.includes('..'));
  const check = statSync(resolve(root, source));
  assert(check.isFile() || check.isDirectory());
  return { id, risk, group, procedure, source };
});
assert.deepEqual(inventory.map(r => r.id),
  Array.from({ length: 26 }, (_, i) => 'QA-' + String(i + 1).padStart(2, '0')));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const surfaces = {
  backend: ['QA-02', 'QA-06', 'QA-07', 'QA-08', 'QA-09', 'QA-13'],
  frontend: ['QA-02', 'QA-03', 'QA-07', 'QA-08', 'QA-09', 'QA-10', 'QA-11', 'QA-22'],
  contracts: ['QA-04', 'QA-05'], e2e: ['QA-03', 'QA-10', 'QA-11', 'QA-12', 'QA-15'],
  assets: ['QA-10', 'QA-14'], infrastructure: ['QA-19', 'QA-20', 'QA-21', 'QA-24'],
  scripts: ['QA-16', 'QA-17', 'QA-18', 'QA-23', 'QA-25'], '.github': ['QA-14', 'QA-26'],
  docs: ['QA-26'], 'compose.yaml': ['QA-01', 'QA-24'],
};
const files = Object.fromEntries(tracked.map(path => {
  const ids = surfaces[path.split('/')[0]] ?? (/^(\.[^/]+|[^/]+\.md)$/.test(path) ? ['QA-26'] : null);
  assert(ids?.every(id => inventory.some(row => row.id === id)), 'Unmapped surface ' + path);
  return [path, ids];
}));
// An evidence file can support several cases in addition to its module's responsibilities.
for (const { id, source } of inventory) {
  const matches = tracked.filter(path => path === source || path.startsWith(source + '/'));
  assert(matches.length > 0, id + ' has no tracked evidence at ' + source);
  for (const path of matches) files[path] = [...new Set([...files[path], id])].sort();
}
console.log(JSON.stringify({ inventory, files }, null, 2));
