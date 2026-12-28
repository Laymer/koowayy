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

// Every version needs both a parameter schema and local attachment conventions.
const geometryFiles = readdirSync(new URL('geometry/', import.meta.url))
  .filter(file => file.endsWith('.schema.json'));
const versions = Array.from(read('geometry/README.md').matchAll(/^\| ([a-z0-9-]+-v[1-9]\d*) \|/gm), m => m[1]);
assert.ok(versions.length > 0 && versions.length === new Set(versions).size, 'Missing or duplicate geometry versions');
checkCoverage(versions.map(key => key + '.schema.json'), geometryFiles, 'Geometry');
const generators = new Map();
let invalidVectors = 0;
for (const key of versions) {
  const schema = JSON.parse(read(`geometry/${key}.schema.json`));
  checkReferences(schema);
  assert.equal(schema.title, key.replace(/-v(\d+)$/, ' v$1'));
  assert.equal(schema.additionalProperties, false);
  checkCoverage(Object.keys(schema.properties), schema.required, key);
  const validate = ajv.compile(schema);
  assert.ok(schema.examples?.length, `Missing ${key} example`);
  for (const parameters of schema.examples) {
    assert.ok(validate(parameters), `${key}: ${ajv.errorsText(validate.errors)}`);
  }
  // Test each required property independently against the known-good control.
  const source = schema.examples[0];
  const reject = (vector, field) => {
    assert.equal(validate(vector), false, key + ' accepted invalid ' + field);
    invalidVectors++;
  };
  reject({ ...source, extraParameter: 1 }, 'unknown field');
  for (const [field, rule] of Object.entries(schema.properties)) {
    const { [field]: removed, ...missing } = source;
    reject(missing, field);
    for (const bad of [null, {}, []]) reject({ ...source, [field]: bad }, field);
    if ('exclusiveMinimum' in rule) reject({ ...source, [field]: rule.exclusiveMinimum }, field);
    if ('minimum' in rule) reject({ ...source, [field]: rule.minimum - 1 }, field);
    if ('maximum' in rule) reject({ ...source, [field]: rule.maximum + 1 }, field);
    if (rule.type === 'integer') reject({ ...source, [field]: removed + 0.5 }, field);
  }
  generators.set(key, validate);
}

function checkGeometry(value, file) {
  if (value === null || typeof value !== 'object') return;
  if (value.type === 'GENERATED') {
    const key = `${value.generator}-v${value.version}`;
    const validate = generators.get(key);
    assert.ok(validate, `${file}: unknown generator ${key}`);
    assert.ok(validate(value.parameters), `${file}: ${key}: ${ajv.errorsText(validate.errors)}`);
  }
  Object.values(value).forEach(child => checkGeometry(child, file));
}
for (const file of files) checkGeometry(JSON.parse(read(`examples/${file}`)), file);
console.log(`Validated ${generators.size} generator versions and ${invalidVectors} invalid parameter vectors.`);
