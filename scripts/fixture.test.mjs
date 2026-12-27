import assert from 'node:assert/strict';
import test from 'node:test';
import { identifyFixture, nuclearParts, seedUuid, verifyBrowserBenchmark, verifyFixture } from './fixture.mjs';

const station = {
  id: 'ba0835b7-82f3-30cc-ad72-67cf2ae59f36', code: 'KDH-001',
  description: 'District heating transfer station', partCount: 10937,
};

test('a count or a plant ID alone cannot identify the fixture', () => {
  verifyFixture([station], 'station');
  for (const change of [{ id: 'other' }, { code: 'other' }, { partCount: 100000 },
    { description: 'DN100 valve stress fixture' }]) {
    assert.throws(() => verifyFixture([{ ...station, ...change }], 'station'));
  }
  assert.throws(() => verifyFixture([station, station], 'station'));
  assert.throws(() => verifyFixture([station], 'unknown'));
  assert.throws(() => verifyFixture([station], 'joint'));
});

const nuclear = {
  code: 'MNP-001', id: 'afc1c99c-6110-3b7e-b2a4-a311e7daff2f', name: 'Mátra Nuclear Power Station',
  description: 'Illustrative nuclear power station with a cutaway containment building',
  partCount: nuclearParts, assemblyCount: 11113,
};

test('a demo has both exact facilities in either order and no other data', () => {
  verifyFixture([station, nuclear], 'demo');
  verifyFixture([nuclear, station], 'demo');
  verifyFixture([nuclear], 'nuclear');
  assert.throws(() => verifyFixture([nuclear], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear], 'station'));
  assert.throws(() => verifyFixture([station, station], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear, nuclear], 'demo'));
  for (const change of [{ id: 'other' }, { code: 'other' }, { name: 'other' }, { partCount: 0 }, { assemblyCount: 0 },
    { description: 'DN100 valve stress fixture' }]) {
    assert.throws(() => verifyFixture([station, { ...nuclear, ...change }], 'demo'));
  }
});

test('browser benchmarks require the intended full fixture and unambiguous plant', () => {
  const joint = { ...station, description: 'DN100 joint fixture', partCount: 35 };
  const stress = { ...station, description: 'DN100 valve stress fixture', partCount: 100000 };
  assert.equal(identifyFixture([joint]), 'joint');
  assert.equal(verifyBrowserBenchmark([station], 'station'), station);
  assert.equal(verifyBrowserBenchmark([stress], 'stress'), stress);
  assert.equal(verifyBrowserBenchmark([nuclear], 'nuclear'), nuclear);
  assert.equal(verifyBrowserBenchmark([station, nuclear], 'demo', 'MNP-001'), nuclear);
  assert.equal(verifyBrowserBenchmark([nuclear, station], 'demo', 'KDH-001'), station);
  assert.throws(() => verifyBrowserBenchmark([station, nuclear], 'demo'), /BENCH_PLANT/);
  assert.throws(() => verifyBrowserBenchmark([station], 'station', 'MNP-001'), /BENCH_PLANT/);
  assert.throws(() => verifyBrowserBenchmark([station]), /BENCH_FIXTURE/);
  assert.throws(() => verifyBrowserBenchmark([joint], 'joint'), /BENCH_FIXTURE/);
  assert.throws(() => verifyBrowserBenchmark([stress], 'station'), /Expected station/);
  assert.throws(() => identifyFixture([]), /exactly one/);
});

test('targeted inspection uses the plant-scoped IDs from the migrator', () => {
  const bolt = 'CW-701-P1-DISCHARGE-CHECK-OUT-B2';
  assert.equal(seedUuid('instance', bolt, 'MNP-001'), 'df8c1a28-4370-3966-ae81-f5e9ff947ac4');
  assert.equal(seedUuid('assembly', 'UNIT-01', 'MNP-001'), '310c57e3-102f-3cc7-b3b1-01728f29accd');
  assert.notEqual(seedUuid('instance', bolt, 'MNP-001'), seedUuid('instance', bolt));
});
