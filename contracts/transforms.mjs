import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL(`examples/${name}.json`, import.meta.url)));
const { nodes } = read('TransformFixture');
const byId = new Map();

// Transform four basis points directly, independently of any matrix library.
function worldPoint(node, point) {
  let [x, y, z] = point;
  for (; node; node = byId.get(node.parentId)) {
    const { rotation, position } = node;
    const [a, b, c] = [rotation.x, rotation.y, rotation.z].map(d => d * Math.PI / 180);
    const { cos, sin } = Math;
    [x, y] = [x * cos(c) - y * sin(c), x * sin(c) + y * cos(c)];
    [x, z] = [x * cos(b) + z * sin(b), z * cos(b) - x * sin(b)];
    [y, z] = [y * cos(a) - z * sin(a), y * sin(a) + z * cos(a)];
    x += position.x;
    y += position.y;
    z += position.z;
  }
  return [x, y, z];
}

for (const node of nodes) {
  assert(!byId.has(node.id), 'Duplicate node');
  assert(node.parentId === null ? byId.size === 0 : byId.has(node.parentId), 'Missing parent');
  const origin = worldPoint(node, [0, 0, 0]);
  const matrix = [];
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    matrix.push(...worldPoint(node, axis).map((value, i) => value - origin[i]), 0);
  }
  matrix.push(...origin, 1);
  matrix.forEach((value, i) => {
    assert(Math.abs(value - node.expectedWorldMatrix[i]) < 1e-9, `${node.id} matrix[${i}]`);
  });
  byId.set(node.id, node);
}

const chunk = read('SceneChunk');
for (const instance of chunk.instances) {
  assert.equal(chunk.definitions[instance.definitionId]?.id, instance.definitionId);
  assert(chunk.assemblies.some(a => a.id === instance.parentAssemblyId));
}
console.log('Verified nested transforms and scene references.');
