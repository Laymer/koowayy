import assert from 'node:assert/strict';

const identities = new Map([
  ['joint', ['DN100 joint fixture', 35]],
  ['station', ['District heating transfer station', 10937]],
  ['stress', ['DN100 valve stress fixture', 100000]],
]);

// These installations deliberately reuse the same plant ID. The seed marker
// and exact inventory distinguish them before any scene chunks are requested.
export function identifyFixture(plants) {
  assert.equal(plants.length, 1, 'Expected exactly one installed fixture');
  const [{ id, code, description, partCount }] = plants;
  assert.equal(id, 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36');
  assert.equal(code, 'KDH-001');
  for (const [fixture, [marker, count]] of identities) {
    if (marker === description && count === partCount) return fixture;
  }
  throw new Error('Unrecognized fixture description or part count');
}

export function verifyFixture(plants, expected) {
  assert(identities.has(expected), 'Unknown fixture');
  assert.equal(identifyFixture(plants), expected, 'Expected ' + expected);
}

export function verifyBrowserBenchmark(plants, expected) {
  assert(['station', 'stress'].includes(expected), 'Set BENCH_FIXTURE to station or stress');
  verifyFixture(plants, expected);
  return plants[0];
}
