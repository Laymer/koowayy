import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { seedUuid } from './fixture.mjs';
import { millionTilePartCodes, traverse } from './scene-traversal.mjs';

const plant = { id: 'plant', code: 'KDH-001', partCount: 1000000, sceneRevision: 7 };
const path = 'plants/plant/scene';
const sample = { wireBytes: 10, decodedBytes: 35 };
const base = {
  plantId: plant.id, sceneRevision: plant.sceneRevision,
  materials: [{ id: 'steel' }], proxies: [],
};
const definitions = {
  w: { id: 'w', code: 'PW-W-17', materialId: 'steel' },
  v: { id: 'v', code: 'valve', materialId: 'steel' },
};
const uuid = n => 'abcdef12-0000-3000-9000-' + String(n).padStart(12, '0');

// Produce one response at a time, including the routing chunk and two detail
// levels per bay. No pre-built list of a million UUIDs exists on either side.
function deployment(count = 100) {
  const codes = count === 100 ? [...millionTilePartCodes()] : null;
  const roots = Array.from({ length: count }, (_, i) => {
    const code = 'TILE-' + String(i + 1).padStart(3, '0');
    return { id: seedUuid('assembly', code), code, descendantPartCount: 10000 };
  });
  function descriptor(tile, index) {
    return { id: tile + '-' + index, assemblyId: roots[tile].id, instanceCount: index ? 200 : 0 };
  }
  return async url => {
    if (url === path) {
      return { sample, data: { ...base, rootAssemblies: roots,
        rootChunks: roots.map((_, i) => descriptor(i, 0)) } };
    }
    const match = url.match(/^plants\/plant\/scene\/chunks\/(\d+)-(\d+)\?revision=7$/);
    assert(match, url);
    const tile = Number(match[1]);
    const index = Number(match[2]);
    const root = roots[tile];
    const chunk = descriptor(tile, index);
    const children = index === 0
      ? Array.from({ length: 25 }, (_, i) => descriptor(tile, i + 1))
      : index <= 25 ? [descriptor(tile, index + 25)] : [];
    const instances = Array.from({ length: chunk.instanceCount }, (_, i) => {
      const offset = (index - 1) * 200 + i;
      const instanceCode = root.code + '-' + (codes ? codes[offset] : offset);
      return {
        id: codes ? seedUuid('instance', instanceCode) : uuid(offset),
        instanceCode, definitionId: /-W[UL]\d$/.test(instanceCode) ? 'w' : 'v',
        parentAssemblyId: root.id,
      };
    });
    return { sample, data: {
      ...base, chunk, assemblies: [root], definitions, children, instances,
      proxies: [{ assemblyId: root.id, materialId: 'steel' }],
    } };
  };
}

test('the 10,000 expected code and UUID pairs match the Java valve tile', () => {
  // StressStation.tile(0).parts(), sorted as UTF-8 "code UUID" lines ending in LF.
  const codes = millionTilePartCodes();
  assert.equal(codes.size, 10000);
  const pairs = [...codes].map(local => {
    const code = 'TILE-001-' + local;
    return code + ' ' + seedUuid('instance', code) + '\n';
  }).sort();
  assert.equal(hash('sha256', pairs.join('')),
    'e0bf14fc244f25ad566fcab61d3cf849a39d8f78ca89a9fd897a4bd1b0efb527');
  assert.equal(seedUuid('instance', 'TILE-100-BAY-025-L5-OUT-S1'),
    'b6d147cf-9d08-3e0d-a397-f0196cf02871');
});

test('visit all 5,100 chunks and verify 400,000 washers across one million UUIDs', async t => {
  const close = t.mock.method(DatabaseSync.prototype, 'close');
  const pass = await traverse(plant, deployment(), 'stress-million');
  assert.equal(close.mock.callCount(), 1);
  assert.equal(pass.rootCount, 100);
  assert.equal(pass.chunks.length, 5100);
  assert.equal(pass.chunks.filter(c => c.instanceCount > 0).length, 5000);
  assert.equal(pass.verifiedWashers, 400000);
  assert.deepEqual(pass.initial, { wireBytes: 1010, decodedBytes: 3535 });
});

test('the temporary database closes even if a large traversal fails without a fixture override', async t => {
  const close = t.mock.method(DatabaseSync.prototype, 'close');
  await assert.rejects(traverse(plant, async () => { throw new Error('network error'); }), /network error/);
  assert.equal(close.mock.callCount(), 1);
});

test('small scenes retain breadth-first metrics and exact duplicate detection', async () => {
  const small = { ...plant, partCount: 10000 };
  const pass = await traverse(small, deployment(1));
  assert.equal(pass.chunks.length, 51);
  assert.equal(pass.chunks[25].id, '0-25');
  assert.equal(pass.chunks[26].id, '0-26');
  assert.equal(pass.verifiedWashers, undefined);
  assert.deepEqual(pass.initial, { wireBytes: 20, decodedBytes: 70 });
  await assert.rejects(traverse(plant, deployment(1), 'stress-million'), /100 tile/);
  await assert.rejects(traverse({ ...small, partCount: 10001 }, deployment(1)), /Incomplete scene/);
});

test('reject corrupt scenes before reporting a pass', async () => {
  const small = { ...plant, partCount: 10000 };
  for (const [subject, change, error] of [
    [small, data => data.instances[0].id = uuid(0), /repeated instance ID/],
    [plant, data => data.instances[0].id = uuid(0).toUpperCase(), /repeated instance ID/],
    [plant, data => data.instances[0].id = 'broken', /Invalid or repeated/],
    [plant, data => data.sceneRevision++, /strictly equal/],
    [plant, data => data.instances.pop(), /Wrong direct count/],
    [plant, data => data.instances[0].definitionId = 'absent', /Missing definition/],
    [plant, data => data.instances[0].parentAssemblyId = 'absent', /Missing assembly/],
    [plant, data => data.proxies[0].materialId = 'wood', /Missing proxy material/],
    [plant, data => data.children.push(data.chunk), /cyclic chunk/],
  ]) {
    const read = deployment(1);
    await assert.rejects(traverse(subject, async url => {
      const response = await read(url);
      if (response.data.chunk?.id === '0-2') change(response.data);
      return response;
    }), error);
  }
});

test('checked installations reject substituted identities, crossed tiles and excess chunk fan-out', async () => {
  for (const [change, error] of [
    [data => data.instances[0].id = uuid(42), /Unexpected instance ID/],
    [data => data.instances[0].instanceCode = data.instances[1].instanceCode, /Unexpected instance ID/],
    [data => {
      const part = data.instances[0];
      part.instanceCode = 'TILE-001-BAY-026-L1-V-BODY';
      part.id = seedUuid('instance', part.instanceCode);
    }, /Unexpected part code/],
    [data => data.instances[0].instanceCode = 'TILE-002-part', /Wrong tile/],
    [data => data.children.length = 5101, /Too many chunks/],
  ]) {
    const read = deployment();
    await assert.rejects(traverse(plant, async url => {
      const response = await read(url);
      if (response.data.chunk?.id === '0-1') change(response.data);
      return response;
    }, 'stress-million'), error);
  }
});
