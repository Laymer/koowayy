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
export const demoNuclearParts = 182933;
export const cityParts = 75973;

function identifyPlant({ id, code, name, description, partCount, assemblyCount }, demo = false) {
  if (code === 'HBC-001') {
    assert.equal(id, '17de1166-04e8-39e5-9b45-5b02aa9dbf82');
    assert.equal(name, 'Harbor City');
    assert.equal(description, 'Metropolitan districts on the Mátra power grid');
    assert.equal(partCount, cityParts);
    assert.equal(assemblyCount, 905);
    return 'city';
  }
  if (code === 'MNP-001') {
    assert.equal(id, 'afc1c99c-6110-3b7e-b2a4-a311e7daff2f');
    assert.equal(name, 'Mátra Nuclear Power Station');
    assert.equal(description, 'Illustrative nuclear power station with a cutaway containment building');
    // Only the shared grid has the 16-module reserve annex.
    assert.equal(partCount, demo ? demoNuclearParts : nuclearParts);
    assert.equal(assemblyCount, demo ? 11130 : 11113);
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
  if (plants.length === 3) {
    const fixtures = plants.map(plant => identifyPlant(plant, true));
    assert.deepEqual(fixtures.sort(), ['city', 'nuclear', 'station'], 'Expected all three facilities');
    return 'demo';
  }
  assert.equal(plants.length, 1, 'Expected exactly one fixture or a three-facility demo');
  const fixture = identifyPlant(plants[0]);
  assert.notEqual(fixture, 'city', 'Harbor City requires the complete demo');
  return fixture;
}

export function verifyFixture(plants, expected) {
  assert(identities.has(expected) || ['nuclear', 'demo'].includes(expected), 'Unknown fixture');
  assert.equal(identifyFixture(plants), expected, 'Expected ' + expected);
}

export function verifyBrowserBenchmark(plants, expected, code) {
  assert(['station', 'nuclear', 'demo', 'stress', 'stress-million'].includes(expected),
    'Set BENCH_FIXTURE to station, nuclear, demo, stress or stress-million');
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

// Alternate between opposite ends of the hall. Repeating this same route
// allows memory comparisons after the cache has filled, independent of API order.
export function stressRoute(fixture, roots) {
  assert(['stress', 'stress-million'].includes(fixture), 'Expected a stress fixture');
  const million = fixture === 'stress-million';
  if (million) verifyMillionTiles(roots);
  else assert.equal(roots.length, 10, 'Expected 10 rows');
  const order = million ? [1, 100, 10, 91, 5, 96, 41, 60, 23, 78] : [1, 10, 2, 9, 3, 8, 4, 7, 5, 6];
  return order.map(n => {
    const code = (million ? 'TILE-' : 'ROW-') + String(n).padStart(3, '0');
    const root = roots.find(r => r.code === code);
    assert(root && root.id === seedUuid('assembly', code) && root.descendantPartCount === 10000,
      'Missing or invalid ' + code);
    const bay = code + '-BAY-013';
    const instanceCode = bay + '-L3-V-J-IN-B2';
    return {
      root: { id: root.id, code },
      child: { id: seedUuid('assembly', bay), code: bay },
      bolt: { id: seedUuid('instance', instanceCode), instanceCode },
    };
  });
}
