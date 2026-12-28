import assert from 'node:assert/strict';
import { navigationWashers, verifyFixture, verifyMillionTiles } from '../fixture.mjs';

export async function navigate(request, fixture, capture) {
  const washers = navigationWashers(fixture);
  const samples = {};
  async function get(name, path) {
    const { data, sample } = await request(path);
    samples[name] = sample;
    if (capture) capture[name] = data;
    return data;
  }

  const start = performance.now();
  const plants = await get('plants', 'plants');
  verifyFixture(plants, fixture);
  const [plant] = plants;
  const path = 'plants/' + plant.id;
  const roots = await get('assemblies', path + '/assemblies');
  assert.equal(roots.reduce((n, a) => n + a.descendantPartCount, 0), plant.partCount);
  if (fixture === 'stress-million') verifyMillionTiles(roots);
  const manifest = await get('manifest', path + '/scene');
  assert.equal(manifest.plantId, plant.id);
  assert.equal(manifest.sceneRevision, plant.sceneRevision);

  async function chunk(name, descriptor) {
    const data = await get(name, path + '/scene/chunks/' + descriptor.id +
      '?revision=' + plant.sceneRevision);
    assert.equal(data.plantId, plant.id);
    assert.equal(data.sceneRevision, plant.sceneRevision);
    assert.equal(data.chunk.id, descriptor.id);
    assert.equal(data.instances.length, descriptor.instanceCount);
    return data;
  }
  const root = await chunk('root', manifest.rootChunks[0]);
  const detail = await chunk('detail', root.children[0]);
  assert(detail.instances.length > 0);

  const search = await get('search', 'catalogue/definitions?q=PW-W-17');
  const definition = search.items.find(item => item.code === 'PW-W-17');
  assert(definition, 'Missing washer definition');
  const occurrences = 'catalogue/definitions/' + definition.id + '/instances?page=';
  const first = await get('firstPage', occurrences + '0');
  assert.equal(first.totalElements, washers);
  assert.equal(first.page, 0);
  assert.equal(first.items.length, first.size);
  const lastPage = Math.ceil(first.totalElements / first.size) - 1;
  const midpoint = Math.floor(first.totalElements / (2 * first.size));
  const middle = await get('middlePage', occurrences + midpoint);
  assert.equal(middle.page, midpoint);
  assert.equal(middle.totalElements, first.totalElements);
  assert.equal(middle.items.length, first.size);
  const last = await get('lastPage', occurrences + lastPage);
  assert.equal(last.page, lastPage);
  assert.equal(last.totalElements, first.totalElements);
  assert.equal(last.items.length, last.totalElements - first.size * lastPage);

  const target = last.items.at(-1);
  assert.equal(target.plantId, plant.id);
  assert.equal(target.definitionId, definition.id);
  const partPath = path + '/parts/' + target.id;
  const part = await get('part', partPath);
  const location = await get('location', partPath + '/location');
  assert.equal(part.id, target.id);
  assert.equal(part.definition.id, definition.id);
  assert.equal(location.partId, target.id);
  assert.equal(location.assemblyPath.at(-1).id, target.parentAssemblyId);
  return {
    wallMs: performance.now() - start,
    decodeMs: Object.values(samples).reduce((sum, s) => sum + s.decodeMs, 0),
    samples,
  };
}
