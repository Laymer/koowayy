import assert from 'node:assert/strict';

const identities = new Map([
  ['joint', ['DN100 joint fixture', 35]],
  ['station', ['District heating transfer station', 10937]],
  ['stress', ['DN100 valve stress fixture', 100000]],
]);

// These installations deliberately reuse the same plant ID. Match the seed
// marker used by StationWriter before traversing a potentially large scene.
export function verifyFixture(plants, expected) {
  assert(identities.has(expected), 'Unknown fixture');
  assert.equal(plants.length, 1, 'Expected exactly one installed fixture');
  const [{ id, code, description, partCount }] = plants;
  assert.equal(id, 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36');
  assert.equal(code, 'KDH-001');
  assert.deepEqual([description, partCount], identities.get(expected), 'Expected ' + expected);
}
