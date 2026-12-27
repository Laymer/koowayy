// Memory diagnostics only. Query after the heap reading, outside frame and request timings.
// Return just the digest of the one settled scene's sorted chunk IDs. Never serialize the heap.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Runs in the page on an array of live Sets. The target is SceneStreamer.resident.
// Only use own data properties so unrelated objects cannot run application getters.
export function residentIds(parts, chunks, publication) {
  function field(item, name) {
    if (item === null || typeof item !== 'object') return undefined;
    return Object.getOwnPropertyDescriptor(item, name)?.value;
  }
  const matches = [];
  collections: for (const collection of this) {
    const ids = [];
    let count = 0;
    let values;
    try {
      values = Set.prototype.values.call(collection);
    } catch {
      // A prototype alone does not establish that an object has Set storage.
      continue;
    }
    for (const group of values) {
      const descriptors = field(group, 'chunks');
      const views = field(group, 'views');
      if (
        field(group, 'state') !== 'loaded' ||
        field(group, 'request') !== null ||
        !Array.isArray(descriptors) ||
        !descriptors.length ||
        !Array.isArray(views) ||
        views.length !== descriptors.length
      )
        continue collections;
      for (const [index, descriptor] of descriptors.entries()) {
        const view = views[index];
        const data = field(view, 'chunk');
        const id = field(descriptor, 'id');
        if (
          field(view, 'failedParts') !== 0 ||
          field(data, 'plantId') !== publication.plantId ||
          field(data, 'sceneRevision') !== publication.revision ||
          field(field(data, 'chunk'), 'id') !== id ||
          (typeof id === 'string' &&
            id.startsWith('city/') &&
            !id.startsWith('city/' + publication.cityRevision + '/'))
        )
          continue collections;
        ids.push(id);
        count += field(descriptor, 'instanceCount');
      }
    }
    if (ids.length === chunks && count === parts) matches.push(ids);
  }
  if (matches.length !== 1) return null;
  const [ids] = matches;
  // Harbor City shares a viewer with Mátra. Its chunk IDs carry the city revision.
  const key = /^(?:city\/[1-9]\d*\/)?[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (new Set(ids).size !== chunks || !ids.every((id) => typeof id === 'string' && key.test(id)))
    return null;
  return ids.sort();
}

export async function residentDigest(cdp, parts, chunks, publication) {
  const objectGroup = 'resident-checkpoint';
  try {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: 'Set.prototype',
      objectGroup,
    });
    const { objects } = await cdp.send('Runtime.queryObjects', {
      prototypeObjectId: result.objectId,
      objectGroup,
    });
    const reply = await cdp.send('Runtime.callFunctionOn', {
      objectId: objects.objectId,
      functionDeclaration: residentIds.toString(),
      arguments: [{ value: parts }, { value: chunks }, { value: publication }],
      returnByValue: true,
      objectGroup,
    });
    const ids = reply.result.value;
    assert(Array.isArray(ids) && ids.length === chunks, 'Cannot identify one settled resident set');
    return createHash('sha256').update(ids.join('\n')).digest('hex');
  } finally {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup });
  }
}
