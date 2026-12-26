import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getBounds, NodeIO } from '@gltf-transform/core';
import validator from 'gltf-validator';

const approved = new URL('../approved/', import.meta.url);
const models = readdirSync(approved).filter((name) => name.endsWith('.glb'));
const read = (name) => new Uint8Array(readFileSync(new URL(name, approved)));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('there is at least one approved model', () => assert.ok(models.length > 0));

for (const name of models) {
  const bytes = read(name);
  const record = JSON.parse(readFileSync(new URL(name.replace(/glb$/, 'model.json'), approved)));

  test(`${name} is a valid, self-contained GLB`, async () => {
    const { issues, info } = await validator.validateBytes(bytes);
    assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages));
    assert.equal(info.totalTriangleCount, record.triangleCount);
    const jsonLength = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
    assert.equal(json.buffers.length, 1);
    assert.ok(!JSON.stringify(json).includes('"uri"'));
  });

  test(`${name} matches its record`, async () => {
    assert.equal(record.approvalStatus, 'APPROVED');
    assert.equal(sha256(bytes), record.processedSha256);
    const [scene] = (await new NodeIO().readBinary(bytes)).getRoot().listScenes();
    const { min, max } = getBounds(scene);
    [record.lengthMm, record.heightMm, record.widthMm].forEach((millimetres, axis) => {
      assert.ok(Math.abs((max[axis] - min[axis]) * 1000 - millimetres) < 0.5);
    });
  });

  test(`${name} consists of closed surfaces that face outward`, async () => {
    const root = (await new NodeIO().readBinary(bytes)).getRoot();
    const edges = new Map();
    let volume = 0;
    let worstAlignment = 1;
    for (const primitive of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
      const [position, normal] = ['POSITION', 'NORMAL'].map((n) => primitive.getAttribute(n));
      const index = primitive.getIndices().getArray();
      for (let i = 0; i < index.length; i += 3) {
        const ids = index.slice(i, i + 3);
        const [a, b, c] = Array.from(ids, (id) => position.getElement(id, []));
        const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
        const minus = (u, v) => u.map((value, axis) => value - v[axis]);
        volume += dot(a, cross(b, c)) / 6;
        const face = cross(minus(b, a), minus(c, a));
        const area = Math.hypot(...face);
        for (const id of ids) {
          worstAlignment = Math.min(worstAlignment, dot(normal.getElement(id, []), face) / area);
        }
        const keys = [a, b, c].map((p) => p.map((v) => Math.round(v * 1e6)).join());
        keys.forEach((from, k) => {
          const to = keys[(k + 1) % 3];
          const [key, direction] = from < to ? [`${from}|${to}`, 1] : [`${to}|${from}`, -1];
          edges.set(key, (edges.get(key) ?? 0) + direction);
        });
      }
    }
    assert.ok(volume > 0);
    assert.ok(worstAlignment > 0.7, `normal alignment ${worstAlignment}`);
    assert.equal([...edges.values()].filter((balance) => balance !== 0).length, 0);
  });
}

test('building the impeller again gives the same file', () => {
  const before = sha256(read('closed-impeller-200.glb'));
  execFileSync(process.execPath, [new URL('build-impeller.mjs', import.meta.url).pathname]);
  assert.equal(sha256(read('closed-impeller-200.glb')), before);
});
