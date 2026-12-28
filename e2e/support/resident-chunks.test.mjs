import assert from 'node:assert/strict';
import test from 'node:test';
import { residentDigest, residentIds } from './resident-chunks.mjs';

const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const publication = { plantId: 'station', revision: 1, cityRevision: null };
const group = (id, instanceCount, state = 'loaded') => ({
  state,
  request: null,
  chunks: [{ id, instanceCount }],
  views: [{ failedParts: 0, chunk: { plantId: 'station', sceneRevision: 1, chunk: { id } } }],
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
  assert.deepEqual(residentIds.call([unrelated, getter, loaded], 35, 2, publication), [a, b]);
  assert.equal(residentIds.call([loaded], 35, 1, publication), null);
  assert.equal(residentIds.call([loaded], 36, 2, publication), null);
  assert.equal(residentIds.call([loaded, new Set(loaded)], 35, 2, publication), null);
});

test('keeps the city revision and separates matching UUIDs in the shared scene', () => {
  const city = 'city/12/' + a;
  const loaded = new Set([group(city, 40), group(a, 35)]);
  assert.deepEqual(
    residentIds.call([Object.create(Set.prototype), loaded], 75, 2, {
      ...publication,
      cityRevision: 12,
    }),
    [a, city],
  );
  assert.equal(residentIds.call([loaded], 75, 2, publication), null);
  assert.equal(residentIds.call([loaded], 75, 2, { ...publication, cityRevision: 13 }), null);
  for (const key of ['city/x/' + a, 'city/0/' + a, 'another/1/' + a]) {
    assert.equal(residentIds.call([new Set([group(key, 1)])], 1, 1, publication), null);
  }
});

test('refuses incomplete, duplicate, malformed and pending groups', () => {
  const failed = group(b, 0);
  failed.views[0].failedParts = 1;
  const wrongId = group(b, 0);
  wrongId.views[0].chunk.chunk.id = a;
  const loaded = new Set([group(a, 35)]);
  assert.equal(residentIds.call([loaded], 35, 1, { ...publication, plantId: 'other' }), null);
  assert.equal(residentIds.call([loaded], 35, 1, { ...publication, revision: 2 }), null);
  const invalid = [
    failed,
    wrongId,
    { ...group(b, 0), views: [] },

    null,
    { state: 'loaded', request: null },
    { state: 'loaded', request: null, chunks: [] },
    group(b, 0, 'loading'),
    { ...group(b, 0), request: {} },
    group('invalid', 0),
    group(a, 0),
  ];
  for (const item of invalid) {
    assert.equal(residentIds.call([new Set([group(a, 35), item])], 35, 2, publication), null);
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
          assert.deepEqual(options.arguments, [
            { value: 35 },
            { value: 2 },
            { value: publication },
          ]);
          if (ids === undefined) throw new Error('CDP unavailable');
          return { result: { value: ids } };
        }
        assert.equal(method, 'Runtime.releaseObjectGroup');
        released++;
      },
    };
  }
  const client = mock([a, b]);
  const digest = await residentDigest(client, 35, 2, publication);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(client.released, 1);
  for (const ids of [null, undefined, [a]]) {
    const bad = mock(ids);
    await assert.rejects(
      residentDigest(bad, 35, 2, publication),
      /Cannot identify|CDP unavailable/,
    );
    assert.equal(bad.released, 1);
  }
});
