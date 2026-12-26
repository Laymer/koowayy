import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const api = parse(read('openapi/openapi.yaml'));
assert.match(api.openapi, /^3\.1\.\d+$/);

// Reject external references before invoking a resolver, including in unused schemas.
function checkReferences(value) {
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' || key === '$dynamicRef') {
      assert.match(child, /^#\//, 'Only local JSON pointers are allowed');
    }
    checkReferences(child);
  }
}
checkReferences(api);
await SwaggerParser.validate(structuredClone(api), { resolve: { external: false } });

function checkCoverage(expected, actual, label) {
  const missing = expected.filter((name) => !actual.includes(name));
  const extra = actual.filter((name) => !expected.includes(name));
  assert.equal(missing.length + extra.length, 0,
    `${label} drift. Missing [${missing.join(', ')}], unexpected [${extra.join(', ')}]`);
}

const section = read('../FULL_IMPLEMENTATION_PLAN.md').match(/^## 8\. .*?(?=^## 9\.)/ms)?.[0];
assert.ok(section, 'Cannot find section 8 of the implementation plan');
const base = section.match(/Base path `([^`]+)`/)?.[1];
assert.ok(base, 'Cannot find the planned API base path');
const endpoints = Array.from(section.matchAll(/^\|\s*([A-Z]+)\s*\|\s*`(\/[^`]+)`\s*\|/gm),
  ([, method, path]) => `${method} ${base}${path}`);
assert.ok(endpoints.length, 'No endpoints found in the plan');

// Require examples for each payload DTO, including collection items, plus the
// imported geometry variant and the independent transform test fixture.
const examples = new Set(['ModelGeometry', 'TransformFixture']);
function collectSchemas(value) {
  if (value === null || typeof value !== 'object') return;
  if (value.$ref) {
    const [, group, name] = value.$ref.match(/^#\/components\/([^/]+)\/([^/]+)$/) ?? [];
    if (group === 'schemas') examples.add(name);
    if (group === 'responses' || group === 'requestBodies') collectSchemas(api.components[group][name]);
    return;
  }
  Object.values(value).forEach(collectSchemas);
}

const actual = [];
for (const [path, item] of Object.entries(api.paths)) {
  for (const [method, operation] of Object.entries(item)) {
    if (!/^(get|post|put|delete|patch|options|head|trace)$/.test(method)) continue;
    collectSchemas(operation.requestBody);
    collectSchemas(operation.responses);
    const servers = operation.servers ?? item.servers ?? api.servers;
    const prefix = servers?.[0]?.url ?? '/';
    actual.push(`${method.toUpperCase()} ${prefix.replace(/\/$/, '')}${path}`);
  }
}
checkCoverage(endpoints, actual, 'API endpoint');

const schemas = api.components.schemas;
const names = Object.keys(schemas);
assert.ok(names.length, 'No component schemas found');
const files = readdirSync(new URL('examples/', import.meta.url)).filter((file) => file.endsWith('.json'));
checkCoverage([...examples].map((name) => `${name}.json`), files, 'Example file');
for (const name of examples) assert.ok(Object.hasOwn(schemas, name), `Missing schema for ${name}.json`);

// Keep the original fragment paths so recursive and nested references work.
const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
ajv.addKeyword('components');
ajv.addKeyword('discriminator'); // Branch constraints are enforced by oneOf and const.
ajv.addSchema({ components: { schemas } }, 'https://koowayy.invalid/openapi');
for (const name of names) {
  assert.ok(ajv.validateSchema(schemas[name]), `${name}: ${ajv.errorsText()}`);
  const validate = ajv.getSchema(`https://koowayy.invalid/openapi#/components/schemas/${name}`);
  if (!examples.has(name)) continue;
  const file = `examples/${name}.json`;
  if (!validate(JSON.parse(read(file)))) {
    throw new Error(ajv.errorsText(validate.errors, { dataVar: file, separator: '\n' }));
  }
}
console.log(`Validated ${actual.length} operations and ${files.length} JSON examples.`);
