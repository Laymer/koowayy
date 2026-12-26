import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyFixture } from './fixture.mjs';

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
