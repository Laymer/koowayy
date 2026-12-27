import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cityParts, demoNuclearParts, identifyFixture, navigationWashers, nuclearParts, seedUuid, stressRoute,
  verifyBrowserBenchmark, verifyFixture, verifyMillionTiles,
} from './fixture.mjs';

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

const standalone = {
  code: 'MNP-001', id: 'afc1c99c-6110-3b7e-b2a4-a311e7daff2f', name: 'Mátra Nuclear Power Station',
  description: 'Illustrative nuclear power station with a cutaway containment building',
  partCount: nuclearParts, assemblyCount: 11113,
};

const nuclear = { ...standalone, partCount: demoNuclearParts, assemblyCount: 11130 };

const city = {
  code: 'HBC-001', id: '17de1166-04e8-39e5-9b45-5b02aa9dbf82', name: 'Harbor City',
  description: 'Metropolitan districts on the Mátra power grid',
  partCount: cityParts, assemblyCount: 905,
};

test('a demo has three exact facilities in any order and no other data', () => {
  verifyFixture([station, nuclear, city], 'demo');
  verifyFixture([city, station, nuclear], 'demo');
  verifyFixture([standalone], 'nuclear');
  assert.throws(() => verifyFixture([nuclear], 'nuclear'));
  assert.throws(() => verifyFixture([city, station, standalone], 'demo'));
  assert.throws(() => identifyFixture([city]), /complete demo/);
  assert.throws(() => verifyFixture([nuclear], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear, city], 'station'));
  assert.throws(() => verifyFixture([station, station, city], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear, nuclear], 'demo'));
  assert.throws(() => verifyFixture([station, nuclear, city, city], 'demo'));
  for (const change of [{ id: 'other' }, { code: 'other' }, { name: 'other' }, { partCount: -1 }, { assemblyCount: -1 },
    { description: 'DN100 valve stress fixture' }]) {
    assert.throws(() => verifyFixture([station, { ...nuclear, ...change }, city], 'demo'));
    assert.throws(() => verifyFixture([station, nuclear, { ...city, ...change }], 'demo'));
  }
});

test('browser benchmarks require the intended full fixture and unambiguous plant', () => {
  const joint = { ...station, description: 'DN100 joint fixture', partCount: 35 };
  const stress = { ...station, description: 'DN100 valve stress fixture', partCount: 100000 };
  assert.equal(identifyFixture([joint]), 'joint');
  assert.equal(verifyBrowserBenchmark([station], 'station'), station);
  assert.equal(verifyBrowserBenchmark([stress], 'stress'), stress);
  assert.equal(verifyBrowserBenchmark([standalone], 'nuclear'), standalone);
  assert.equal(verifyBrowserBenchmark([nuclear, city, station], 'demo', 'HBC-001'), city);
  assert.equal(verifyBrowserBenchmark([station, nuclear, city], 'demo', 'MNP-001'), nuclear);
  assert.equal(verifyBrowserBenchmark([nuclear, city, station], 'demo', 'KDH-001'), station);
  assert.throws(() => verifyBrowserBenchmark([station, nuclear, city], 'demo'), /BENCH_PLANT/);
  assert.throws(() => verifyBrowserBenchmark([station], 'station', 'MNP-001'), /BENCH_PLANT/);
  assert.throws(() => verifyBrowserBenchmark([station]), /BENCH_FIXTURE/);
  assert.throws(() => verifyBrowserBenchmark([joint], 'joint'), /BENCH_FIXTURE/);
  assert.throws(() => verifyBrowserBenchmark([stress], 'station'), /Expected station/);
  assert.throws(() => identifyFixture([]), /exactly one/);
});

test('the million-part deployment requires its own seed marker and inventory', () => {
  const million = { ...station, description: 'DN100 valve million-part fixture', partCount: 1000000 };
  assert.equal(identifyFixture([million]), 'stress-million');
  verifyFixture([million], 'stress-million');
  for (const change of [{ id: 'other' }, { code: 'other' }, { partCount: 100000 },
    { description: 'DN100 valve stress fixture' }]) {
    assert.throws(() => verifyFixture([{ ...million, ...change }], 'stress-million'));
  }
  assert.throws(() => verifyFixture([million], 'stress'), /Expected stress/);
  assert.equal(verifyBrowserBenchmark([million], 'stress-million'), million);
  assert.throws(() => verifyBrowserBenchmark([million], 'stress'), /Expected stress/);
  assert.throws(() => verifyBrowserBenchmark([station], 'stress-million'), /Expected stress-million/);
  assert.equal(navigationWashers('station'), 3632);
  assert.equal(navigationWashers('stress'), 40000);
  assert.equal(navigationWashers('stress-million'), 400000);
  assert.throws(() => navigationWashers('joint'), /BENCH_FIXTURE/);
  assert.throws(() => navigationWashers(undefined), /BENCH_FIXTURE/);
});

test('one distinct assembly is required for every 10,000-part tile', () => {
  const roots = Array.from({ length: 100 }, (_, i) => {
    const code = 'TILE-' + String(i + 1).padStart(3, '0');
    return { id: seedUuid('assembly', code), code, descendantPartCount: 10000 };
  });
  assert.equal(roots[0].id, 'd0e1ee0d-53c1-3db3-bc75-747e3b919db3');
  assert.equal(verifyMillionTiles(roots.toReversed()).size, 100);
  assert.throws(() => verifyMillionTiles(roots.slice(1)), /100 tile/);
  for (const change of [{ id: roots[1].id }, { code: 'TILE-002' }, { code: 'TILE-101' },
    { descendantPartCount: 9999 }]) {
    assert.throws(() => verifyMillionTiles([{ ...roots[0], ...change }, ...roots.slice(1)]));
  }
});

test('targeted inspection uses the plant-scoped IDs from the migrator', () => {
  assert.equal(seedUuid('instance', 'D09-B5-T1-SPIRE', 'HBC-001'), '902ddfe5-e4a6-3503-be28-01a2b385c696');
  const bolt = 'CW-701-P1-DISCHARGE-CHECK-OUT-B2';
  assert.equal(seedUuid('instance', bolt, 'MNP-001'), 'df8c1a28-4370-3966-ae81-f5e9ff947ac4');
  assert.equal(seedUuid('assembly', 'UNIT-01', 'MNP-001'), '310c57e3-102f-3cc7-b3b1-01728f29accd');
  assert.notEqual(seedUuid('instance', bolt, 'MNP-001'), seedUuid('instance', bolt));
});

test('stress navigation visits distant fasteners without scanning the scene', () => {
  for (const [fixture, prefix, count] of [['stress', 'ROW-', 10], ['stress-million', 'TILE-', 100]]) {
    const roots = Array.from({ length: count }, (_, i) => {
      const code = prefix + String(i + 1).padStart(3, '0');
      return { id: seedUuid('assembly', code), code, descendantPartCount: 10000 };
    });
    const route = stressRoute(fixture, roots);
    assert.deepEqual(stressRoute(fixture, roots.toReversed()), route);
    assert.equal(route.length, 10);
    assert.equal(new Set(route.map(r => r.root.id)).size, 10);
    assert.equal(route[0].root.id, roots[0].id);
    assert.equal(route[1].root.id, roots.at(-1).id);
    for (const { root, child, bolt } of route) {
      assert.equal(child.id, seedUuid('assembly', root.code + '-BAY-013'));
      assert.equal(bolt.instanceCode, child.code + '-L3-V-J-IN-B2');
      assert.equal(bolt.id, seedUuid('instance', bolt.instanceCode));
    }
    assert.throws(() => stressRoute(fixture, roots.slice(1)));
    assert.throws(() => stressRoute(fixture, [roots[1], ...roots.slice(1)]));
  }
  assert.throws(() => stressRoute('station', []));
});
