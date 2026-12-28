import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';

const { parse } = createRequire(new URL('../contracts/package.json', import.meta.url))('yaml');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const [baseRef, ...extra] = process.argv.slice(2);
if (!baseRef || extra.length) throw new Error('Usage: node scripts/compatibility.mjs BASE_COMMIT');
const base = git('rev-parse', '--verify', '--end-of-options', baseRef + '^{commit}');
process.chdir(git('rev-parse', '--show-toplevel'));

// A rename must appear as a deletion plus an addition, even when Git detects a move.
const modified = git('diff', '--no-renames', '--name-only', '--diff-filter=a', base, 'HEAD', '--',
  'backend/src/main/resources/db/migration/', 'backend/src/main/resources/db/ha/', 'contracts/geometry/*.schema.json');
if (modified) throw new Error('Add a new migration or generator version. Published files changed:\n' + modified);

function api(commit) {
  const document = parse(git('show', commit + ':contracts/openapi/openapi.yaml'));
  if (!Object.keys(document.paths).length || !Object.keys(document.components.schemas).length) {
    throw new Error('Empty OpenAPI baseline or candidate');
  }
  delete document.info; // Release metadata can change independently of the wire contract.
  return document;
}

function unchanged(original, candidate, location) {
  if (!isDeepStrictEqual(original, candidate)) throw new Error('Incompatible change at ' + location);
}

const { paths, components, ...settings } = api(base);
const { paths: nextPaths, components: nextComponents, ...nextSettings } = api('HEAD');
unchanged(settings, nextSettings, 'OpenAPI settings');

// A closed response schema rejects even optional extra fields. Keep each published
// definition intact and allow new named components alongside the existing ones.
for (const [group, entries] of Object.entries(components)) {
  for (const [name, definition] of Object.entries(entries)) {
    unchanged(definition, nextComponents[group]?.[name], 'components/' + group + '/' + name);
  }
}

function queryParameter(parameter) {
  if (!parameter.$ref) return parameter;
  const name = parameter.$ref.match(/^#\/components\/parameters\/([\w.-]+)$/)?.[1];
  return name && nextComponents.parameters?.[name];
}

for (const [path, item] of Object.entries(paths)) {
  const candidate = nextPaths[path];
  if (!candidate) throw new Error('Missing path ' + path);
  for (const method of new Set([...Object.keys(item), ...Object.keys(candidate)])) {
    const location = method + ' ' + path;
    if (!/^(get|post|put|delete|patch|options|head|trace)$/.test(method)) {
      unchanged(item[method], candidate[method], location);
      continue;
    }
    if (!item[method]) continue;
    if (!candidate[method]) throw new Error('Missing operation ' + location);
    const { parameters = [], ...operation } = item[method];
    const { parameters: pending = [], ...nextOperation } = candidate[method];
    unchanged(operation, nextOperation, location);
    const additions = [...pending];
    for (const original of parameters) {
      const index = additions.findIndex(entry => isDeepStrictEqual(entry, original));
      if (index < 0) throw new Error('Changed parameter at ' + location);
      additions.splice(index, 1);
    }
    const queryNames = new Set([...(item.parameters ?? []), ...parameters]
      .map(queryParameter).filter(p => p.in === 'query').map(p => p.name));
    for (const entry of additions) {
      const parameter = queryParameter(entry);
      if (parameter?.in !== 'query' || parameter.required) {
        throw new Error('Only optional query parameters may be added to ' + location);
      }
      if (!parameter.name || queryNames.has(parameter.name)) {
        throw new Error('Missing or duplicate query name at ' + location);
      }
      queryNames.add(parameter.name);
    }
  }
}

console.log('Verified API compatibility, migrations and versioned geometry against ' + base);
