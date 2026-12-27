import assert from 'node:assert/strict';
import { hash } from 'node:crypto';

const identities = new Map([
  ['joint', { marker: 'DN100 joint fixture', count: 35 }],
  ['station', { marker: 'District heating transfer station', count: 10937, washers: 3632 }],
  ['stress', { marker: 'DN100 valve stress fixture', count: 100000, washers: 40000 }],
  ['stress-million', { marker: 'DN100 valve million-part fixture', count: 1000000, washers: 400000 }],
]);

// Freeze the published inventory independently of the seed implementation.
export const nuclearParts = 181524;

function identifyPlant({ id, code, name, description, partCount, assemblyCount }) {
  if (code === 'MNP-001') {
    assert.equal(id, 'afc1c99c-6110-3b7e-b2a4-a311e7daff2f');
    assert.equal(name, 'Mátra Nuclear Power Station');
    assert.equal(description, 'Illustrative nuclear power station with a cutaway containment building');
    assert.equal(partCount, nuclearParts);
    assert.equal(assemblyCount, 11113);
    return 'nuclear';
  }
  // These installations deliberately reuse the same plant ID. Match the seed
  // marker and exact inventory before requesting any scene chunks.
  assert.equal(id, 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36');
  assert.equal(code, 'KDH-001');
  for (const [fixture, { marker, count }] of identities) {
    if (marker === description && count === partCount) return fixture;
  }
  throw new Error('Unrecognized fixture description or part count');
}

export function identifyFixture(plants) {
  if (plants.length === 2) {
    assert.deepEqual(plants.map(identifyPlant).sort(), ['nuclear', 'station'], 'Expected both facilities');
    return 'demo';
  }
  assert.equal(plants.length, 1, 'Expected exactly one fixture or a two-facility demo');
  return identifyPlant(plants[0]);
}

export function verifyFixture(plants, expected) {
  assert(identities.has(expected) || ['nuclear', 'demo'].includes(expected), 'Unknown fixture');
  assert.equal(identifyFixture(plants), expected, 'Expected ' + expected);
}

export function verifyBrowserBenchmark(plants, expected, code) {
  assert(['station', 'nuclear', 'demo', 'stress'].includes(expected),
    'Set BENCH_FIXTURE to station, nuclear, demo or stress');
  verifyFixture(plants, expected);
  if (expected !== 'demo' && !code) return plants[0];
  const plant = plants.find(p => p.code === code);
  assert(plant, 'Set BENCH_PLANT to an installed plant code');
  return plant;
}

// Match the Java SeedIds namespace so a browser can inspect one instance without
// materializing the rest of the facility.
export function seedUuid(kind, code, plant = 'KDH-001') {
  const bytes = hash('md5', 'koowayy/' + kind + '/' + plant + '/' + code, 'buffer');
  bytes[6] = (bytes[6] & 0x0f) | 0x30;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function navigationWashers(fixture) {
  const count = identities.get(fixture)?.washers;
  assert(count, 'Set BENCH_FIXTURE to station, stress or stress-million');
  return count;
}

export function verifyMillionTiles(roots) {
  assert.equal(roots.length, 100, 'Expected 100 tile assemblies');
  const expected = new Set(Array.from({ length: 100 }, (_, i) =>
    'TILE-' + String(i + 1).padStart(3, '0')));
  const tiles = new Map();
  for (const { id, code, descendantPartCount } of roots) {
    assert(expected.delete(code), 'Unexpected or repeated tile code ' + code);
    assert.equal(id, seedUuid('assembly', code), 'Unexpected tile assembly ID for ' + code);
    assert.equal(descendantPartCount, 10000, 'Wrong inventory for ' + code);
    tiles.set(id, { code, chunks: 0, parts: 0, washers: 0 });
  }
  return tiles;
}
