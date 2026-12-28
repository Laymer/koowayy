import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('compatibility.mjs', import.meta.url));
const migration = 'backend/src/main/resources/db/migration/V1__init.sql';
const ha = 'backend/src/main/resources/db/ha/V8__session.sql';
const schema = 'contracts/geometry/bolt-v1.schema.json';
const spec = 'contracts/openapi/openapi.yaml';
const original = {
  servers: [{ url: '/api/v1' }],
  security: [{ Session: [] }],
  components: {
    schemas: { Id: { type: 'string', format: 'uuid' } },
    parameters: { page: { name: 'page', in: 'query', schema: { type: 'integer' } } },
  },
  paths: {
    '/plants': {
      parameters: [{ name: 'sort', in: 'query' }],
      get: {
        parameters: [{ $ref: '#/components/parameters/page' }],
        responses: { 200: { description: 'Plant list' } },
      },
    },
  },
};

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'compatibility-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  function write(path, data) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), data);
  }
  function commit(api) {
    write(spec, JSON.stringify(api));
    git('add', '-A');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
      'commit', '--no-gpg-sign', '-qm', 'Fixture');
  }
  git('init', '-q');
  write(migration, 'SELECT 1;');
  write(ha, 'SELECT 8;');
  write(schema, '{}');
  commit(original);
  const base = git('rev-parse', 'HEAD');
  const check = (args = [base]) => spawnSync(process.execPath, [script, ...args],
    { cwd: join(cwd, 'contracts'), encoding: 'utf8' });
  return { cwd, write, commit, check };
}

test('allow new versions, paths, operations, components and optional query parameters', t => {
  const { write, commit, check } = fixture(t);
  const next = structuredClone(original);
  next.paths['/new'] = {};
  next.paths['/plants'].head = { responses: { 204: { description: 'No content' } } };
  next.components.parameters.size = { name: 'size', in: 'query' };
  next.paths['/plants'].get.parameters.unshift(
    { $ref: '#/components/parameters/size' }, { name: 'q', in: 'query' });
  write(migration.replace('V1', 'V2'), 'SELECT 2;');
  write(schema.replace('v1', 'v2'), '{}');
  commit(next);
  const result = check();
  assert.equal(result.status, 0, result.stderr);
});

test('reject missing or invalid baselines', t => {
  const { check } = fixture(t);
  for (const args of [[], ['missing-commit']]) assert.equal(check(args).status, 1);
});

for (const [name, change, error] of [
  ['edit SQL', ({ write }) => write(migration, 'SELECT 2;'), /V1__init/],
  ['edit HA SQL', ({ write }) => write(ha, 'SELECT 9;'), /V8__session/],
  ['move SQL', ({ cwd }) => renameSync(join(cwd, migration), join(cwd, 'moved.sql')), /V1__init/],
  ['delete schema', ({ cwd }) => rmSync(join(cwd, schema)), /bolt-v1/],
  ['remove security', (_, api) => delete api.security, /OpenAPI settings/],
  ['change identifier', (_, api) => delete api.components.schemas.Id.format, /schemas\/Id/],
  ['remove path', (_, api) => api.paths = { '/other': {} }, /Missing path/],
  ['override server', (_, api) => api.paths['/plants'].servers = [], /servers/],
  ['remove method', (_, api) => delete api.paths['/plants'].get, /Missing operation/],
  ['remove response', (_, api) => delete api.paths['/plants'].get.responses[200], /Incompatible change/],
  ['remove query', (_, api) => delete api.paths['/plants'].get.parameters, /Changed parameter/],
  ['duplicate referenced query', (_, api) => {
    api.paths['/plants'].get.parameters.push({ name: 'page', in: 'query', schema: { type: 'string' } });
  }, /duplicate query/],
  ['shadow inherited query', (_, api) => {
    api.paths['/plants'].get.parameters.push({ name: 'sort', in: 'query' });
  }, /duplicate query/],
  ['duplicate new query', (_, api) => {
    api.paths['/plants'].get.parameters.push({ name: 'q', in: 'query' }, { name: 'q', in: 'query' });
  }, /duplicate query/],
  ['require query', (_, api) => {
    api.components.parameters.limit = { name: 'limit', in: 'query', required: true };
    api.paths['/plants'].get.parameters.push({ $ref: '#/components/parameters/limit' });
  }, /Only optional/],
  ['empty paths', (_, api) => api.paths = {}, /Empty OpenAPI/],
]) {
  test('reject ' + name, t => {
    const repo = fixture(t);
    const next = structuredClone(original);
    change(repo, next);
    repo.commit(next);
    const result = repo.check();
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  });
}
