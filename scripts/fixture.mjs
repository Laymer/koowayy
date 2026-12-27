import assert from 'node:assert/strict';

const identities = new Map([
  ['joint', ['DN100 joint fixture', 35]],
  ['station', ['District heating transfer station', 10937]],
  ['stress', ['DN100 valve stress fixture', 100000]],
]);

// Freeze the published inventory independently of the seed implementation.
export const nuclearParts = 18028;

function identifyPlant({ id, code, name, description, partCount, assemblyCount }) {
  if (code === 'MNP-001') {
    assert.equal(id, 'afc1c99c-6110-3b7e-b2a4-a311e7daff2f');
    assert.equal(name, 'Mátra Nuclear Power Station');
    assert.equal(description, 'Illustrative nuclear power station with a cutaway containment building');
    assert.equal(partCount, nuclearParts);
    assert.equal(assemblyCount, 1107);
    return 'nuclear';
  }
  // These installations deliberately reuse the same plant ID. Match the seed
  // marker and exact inventory before requesting any scene chunks.
  assert.equal(id, 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36');
  assert.equal(code, 'KDH-001');
  for (const [fixture, [marker, count]] of identities) {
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
