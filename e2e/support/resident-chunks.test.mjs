import assert from 'node:assert/strict';
import test from 'node:test';
import { residentDigest, residentIds } from './resident-chunks.mjs';

const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const group = (id, instanceCount, state = 'loaded') => ({
  state,
  request: null,
  chunks: [{ id, instanceCount }],
});

test('matches one fully loaded set of chunks including routing nodes', () => {
  const unrelated = new Set([{}, null, 2]);
  const getter = new Set([
    {
      get chunks() {
        throw new Error('Unrelated getter');
      },
    },
  ]);
  const loaded = new Set([group(b, 0), group(a, 35)]);
  assert.deepEqual(residentIds.call([unrelated, getter, loaded], 35, 2), [a, b]);
  assert.equal(residentIds.call([loaded], 35, 1), null);
  assert.equal(residentIds.call([loaded], 36, 2), null);
  assert.equal(residentIds.call([loaded, new Set(loaded)], 35, 2), null);
});

test('keeps the city revision and separates matching UUIDs in the shared scene', () => {
  const city = 'city/12/' + a;
  const loaded = new Set([group(city, 40), group(a, 35)]);
  assert.deepEqual(residentIds.call([Object.create(Set.prototype), loaded], 75, 2), [a, city]);
  for (const key of ['city/x/' + a, 'city/0/' + a, 'another/1/' + a]) {
    assert.equal(residentIds.call([new Set([group(key, 1)])], 1, 1), null);
  }
});

test('refuses incomplete, duplicate, malformed and pending groups', () => {
  const invalid = [
    null,
    { state: 'loaded', request: null },
    { state: 'loaded', request: null, chunks: [] },
    group(b, 0, 'loading'),
    { ...group(b, 0), request: {} },
    group('invalid', 0),
    group(a, 0),
  ];
  for (const item of invalid) {
    assert.equal(residentIds.call([new Set([group(a, 35), item])], 35, 2), null);
  }
});

test('releases all CDP references on success, inconsistent observations and exceptions', async () => {
  function mock(ids) {
    let released = 0;
    return {
      get released() {
        return released;
      },
      async send(method, options) {
        assert.equal(options.objectGroup, 'resident-checkpoint');
        if (method === 'Runtime.evaluate') return { result: { objectId: 'proto' } };
        if (method === 'Runtime.queryObjects') {
          assert.equal(options.prototypeObjectId, 'proto');
          return { objects: { objectId: 'sets' } };
        }
        if (method === 'Runtime.callFunctionOn') {
          assert.equal(options.objectId, 'sets');
          assert.deepEqual(options.arguments, [{ value: 35 }, { value: 2 }]);
          if (ids === undefined) throw new Error('CDP unavailable');
          return { result: { value: ids } };
        }
        assert.equal(method, 'Runtime.releaseObjectGroup');
        released++;
      },
    };
  }
  const client = mock([a, b]);
  const digest = await residentDigest(client, 35, 2);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(client.released, 1);
  for (const ids of [null, undefined, [a]]) {
    const bad = mock(ids);
    await assert.rejects(residentDigest(bad, 35, 2), /Cannot identify|CDP unavailable/);
    assert.equal(bad.released, 1);
  }
});
