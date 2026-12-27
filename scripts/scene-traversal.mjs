import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { seedUuid, verifyMillionTiles } from './fixture.mjs';

function checkScene(payload, plant) {
  assert.equal(payload.plantId, plant.id);
  assert.equal(payload.sceneRevision, plant.sceneRevision);
  const materials = new Set(payload.materials.map(m => m.id));
  const assemblies = new Set((payload.rootAssemblies ?? payload.assemblies).map(a => a.id));
  for (const { assemblyId, materialId } of payload.proxies) {
    assert(assemblies.has(assemblyId), 'Missing proxy assembly ' + assemblyId);
    assert(materials.has(materialId), 'Missing proxy material ' + materialId);
  }
  return { materials, assemblies };
}

// The empty database name creates a private temporary file, removed on close.
// Keep small fixtures on the original in-memory path. Use the same disk-backed
// check for large plants even when BENCH_FIXTURE is omitted.
export async function traverse(plant, request, fixture) {
  const db = plant.partCount > 100000 ? new DatabaseSync('') : undefined;
  try {
    return await readScene(plant, request, fixture, trackIds(db));
  } finally {
    db?.close();
  }
}

function trackIds(db) {
  if (!db) {
    const ids = new Set();
    return id => !ids.has(id) && ids.add(id);
  }

  // Store full UUIDs, including every bit, in a single B-tree. Limit the
  // page cache to 4 MiB and leave the scratch transaction uncommitted.
  db.exec(`
    PRAGMA cache_size = -4096;
    PRAGMA mmap_size = 0;
    CREATE TABLE seen (id BLOB PRIMARY KEY) WITHOUT ROWID;
    BEGIN;
  `);
  const insert = db.prepare("INSERT INTO seen VALUES (unhex(?, '-')) ON CONFLICT DO NOTHING");
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  return id => uuid.test(id) && insert.run(id).changes === 1;
}

// The valve template is identical in each tile. Keep only the 10,000 local
// codes and validate each complete code against its own tile and UUID. With
// distinct UUIDs and the exact per-tile count, every expected part occurs once.
export function millionTilePartCodes() {
  const line = ['V-BODY', 'V-WHEEL', 'V-IN-END', 'V-OUT-START'];
  for (const side of ['IN', 'OUT']) {
    line.push('V-' + side + '-S1', 'V-J-' + side + '-G');
    for (const part of ['SADDLE', 'BEND', 'END', 'S1']) line.push(side + '-' + part);
    for (let hole = 1; hole <= 8; hole++) {
      for (const part of ['B', 'WU', 'WL', 'N']) line.push('V-J-' + side + '-' + part + hole);
    }
  }
  const codes = new Set();
  for (let bay = 1; bay <= 25; bay++) {
    const prefix = 'BAY-' + String(bay).padStart(3, '0') + '-L';
    for (let i = 1; i <= 5; i++) {
      for (const part of line) codes.add(prefix + i + '-' + part);
    }
  }
  return codes;
}

async function readScene(plant, request, fixture, remember) {
  const path = 'plants/' + plant.id + '/scene';
  const { data: manifest, sample } = await request(path);
  checkScene(manifest, plant);
  const tiles = fixture === 'stress-million' ? verifyMillionTiles(manifest.rootAssemblies) : null;
  const tileCodes = tiles ? millionTilePartCodes() : null;
  if (tiles) {
    assert.equal(manifest.rootChunks.length, tiles.size, 'Expected one root chunk per tile');
    assert.deepEqual(new Set(manifest.rootChunks.map(c => c.assemblyId)), new Set(tiles.keys()));
  }
  let instances = 0;
  const visited = new Set();
  const queue = manifest.rootChunks.map(descriptor =>
    ({ descriptor, tile: tiles?.get(descriptor.assemblyId) }));
  const chunks = [];
  const initial = { wireBytes: sample.wireBytes, decodedBytes: sample.decodedBytes };
  for (const { descriptor, tile } of queue) {
    const { id, instanceCount } = descriptor;
    assert(!visited.has(id), 'Duplicate or cyclic chunk ' + id);
    visited.add(id);
    const { data, sample: chunk } = await request(path + '/chunks/' + id + '?revision=' + plant.sceneRevision);
    const { materials, assemblies } = checkScene(data, plant);
    assert.deepEqual(data.chunk, descriptor);
    assert.equal(data.instances.length, instanceCount, 'Wrong direct count for ' + id);
    assert(assemblies.has(descriptor.assemblyId), 'Missing chunk assembly for ' + id);
    for (const [key, definition] of Object.entries(data.definitions)) {
      assert.equal(definition.id, key);
      assert(materials.has(definition.materialId),
        'Missing material on ' + key);
    }
    for (const part of data.instances) {
      assert(part.id && remember(part.id), 'Invalid or repeated instance ID ' + part.id);
      instances++;
      assert(assemblies.has(part.parentAssemblyId), 'Missing assembly for ' + part.id);
      assert(Object.hasOwn(data.definitions, part.definitionId), 'Missing definition for ' + part.id);
      if (tile) {
        assert(part.instanceCode.startsWith(tile.code + '-'), 'Wrong tile for ' + part.id);
        assert(tileCodes.has(part.instanceCode.slice(tile.code.length + 1)),
          'Unexpected part code ' + part.instanceCode);
        assert.equal(part.id.toLowerCase(), seedUuid('instance', part.instanceCode),
          'Unexpected instance ID for ' + part.instanceCode);
        if (data.definitions[part.definitionId].code === 'PW-W-17') tile.washers++;
      }
    }
    if (visited.size <= manifest.rootChunks.length) {
      initial.wireBytes += chunk.wireBytes;
      initial.decodedBytes += chunk.decodedBytes;
    }
    chunks.push({ ...chunk, id, instanceCount });
    if (tile) {
      tile.chunks++;
      tile.parts += instanceCount;
      assert(queue.length + data.children.length <= 5100, 'Too many chunks');
    }
    for (const child of data.children) queue.push({ descriptor: child, tile });
  }
  assert.equal(instances, plant.partCount, 'Incomplete scene for ' + plant.code);
  let verifiedWashers;
  if (tiles) {
    verifiedWashers = 0;
    for (const tile of tiles.values()) {
      assert.equal(tile.chunks, 51, 'Wrong chunk count for ' + tile.code);
      assert.equal(tile.parts, 10000, 'Wrong part count for ' + tile.code);
      assert.equal(tile.washers, 4000, 'Wrong washer count for ' + tile.code);
      verifiedWashers += tile.washers;
    }
  }
  return { manifest: sample, rootCount: manifest.rootChunks.length, initial, chunks, verifiedWashers };
}
