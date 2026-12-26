/**
 * Models the spare pump impeller and writes it as GLB with its provenance record.
 * The result is deterministic: the same script and dependencies give the same bytes.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ShapeUtils, Vector2 } from 'three';

const MM = 0.001;
const SEGMENTS = 96;
const OUTER_RADIUS = 100;
const VANES = 6;
const VANE = { innerRadius: 41, outerRadius: 98, thickness: 5, angle: 28, stations: 20 };

const positions = [];
const normals = [];
const indices = [];

/** Adds a flat or smooth polygon as a triangle fan. Corners run counterclockwise from outside. */
function face(corners, cornerNormals) {
  const base = positions.length / 3;
  corners.forEach((corner, i) => {
    positions.push(...corner.map((value) => value * MM));
    normals.push(...(cornerNormals[i] ?? cornerNormals[0]));
  });
  for (let i = 2; i < corners.length; i++) indices.push(base, base + i - 1, base + i);
}

/** Solid of revolution about Y. The [radius, y] profile runs counterclockwise. */
function revolve(profile) {
  profile.forEach(([r0, y0], i) => {
    const [r1, y1] = profile[(i + 1) % profile.length];
    const length = Math.hypot(r1 - r0, y1 - y0);
    const [out, up] = [(y1 - y0) / length, (r0 - r1) / length];
    for (let s = 0; s < SEGMENTS; s++) {
      const [a, b] = [s, s + 1].map((step) => (step / SEGMENTS) * 2 * Math.PI);
      const at = (r, y, angle) => [r * Math.cos(angle), y, -r * Math.sin(angle)];
      const [na, nb] = [a, b].map((angle) => at(out, up, angle));
      face([at(r0, y0, a), at(r0, y0, b), at(r1, y1, b), at(r1, y1, a)], [na, nb, nb, na]);
    }
  });
}

/** Lower surface of the front shroud, a cone from the eye to the rim. */
const shroudY = (radius) => 28 + ((radius - 48) * (19 - 28)) / (OUTER_RADIUS - 48);

/** Backward-curved vane along a logarithmic spiral. Its edges end inside the two shrouds. */
function vane(offset) {
  const { innerRadius, outerRadius, thickness, angle, stations } = VANE;
  const slope = Math.tan((angle * Math.PI) / 180);
  const stationAt = (i) => {
    const radius = innerRadius * (outerRadius / innerRadius) ** (i / stations);
    const theta = offset - Math.log(radius / innerRadius) / slope;
    // Direction of the spiral as the radius grows, and its left-hand normal.
    const tangent = new Vector2(slope, -1).normalize().rotateAround(new Vector2(), theta);
    const normal = new Vector2(-tangent.y, tangent.x);
    const center = new Vector2(radius, 0).rotateAround(new Vector2(), theta);
    const side = (sign) => center.clone().addScaledVector(normal, (sign * thickness) / 2);
    return { left: side(1), right: side(-1), normal, tangent, top: shroudY(Math.max(radius, 48)) + 2 };
  };
  const bottom = 4;
  const point = ({ x, y }, height) => [x, height, -y];
  const direction = ({ x, y }, sign) => [x * sign, 0, -y * sign];
  const all = Array.from({ length: stations + 1 }, (_, i) => stationAt(i));
  for (let i = 0; i < stations; i++) {
    const [p, q] = [all[i], all[i + 1]];
    face(
      [point(p.right, bottom), point(q.right, bottom), point(q.right, q.top), point(p.right, p.top)],
      [direction(p.normal, -1), direction(q.normal, -1), direction(q.normal, -1), direction(p.normal, -1)],
    );
    face(
      [point(q.left, bottom), point(p.left, bottom), point(p.left, p.top), point(q.left, q.top)],
      [direction(q.normal, 1), direction(p.normal, 1), direction(p.normal, 1), direction(q.normal, 1)],
    );
    face([point(p.right, p.top), point(q.right, q.top), point(q.left, q.top), point(p.left, p.top)], [[0, 1, 0]]);
    face([point(p.left, bottom), point(q.left, bottom), point(q.right, bottom), point(p.right, bottom)], [[0, -1, 0]]);
  }
  const [first, last] = [all[0], all[stations]];
  face([point(first.left, bottom), point(first.right, bottom), point(first.right, first.top), point(first.left, first.top)], [direction(first.tangent, -1)]);
  face([point(last.right, bottom), point(last.left, bottom), point(last.left, last.top), point(last.right, last.top)], [direction(last.tangent, 1)]);
}

/** Back shroud and hub with a keyed bore, as one prism below and a tapered hub above. */
function hub() {
  revolve([[24, 5], [24, 0], [OUTER_RADIUS, 0], [OUTER_RADIUS, 5], [38, 8], [28, 26], [28, 42], [24, 42]]);
  // The core has a 25 mm bore with an 8 × 3.3 mm keyway, so it is not a solid of revolution.
  const outer = Array.from({ length: 48 }, (_, i) => new Vector2(24.5, 0).rotateAround(new Vector2(), (i / 48) * 2 * Math.PI));
  const [bore, halfKey, keyDepth] = [12.5, 4, 15.8];
  const from = Math.asin(halfKey / bore);
  const inner = Array.from({ length: 33 }, (_, i) =>
    new Vector2(bore, 0).rotateAround(new Vector2(), from + (i / 32) * (2 * Math.PI - 2 * from)),
  );
  inner.push(new Vector2(keyDepth, -halfKey), new Vector2(keyDepth, halfKey));
  const [low, high] = [0.2, 41.8]; // Just inside the outer hub, so that faces never coincide.
  const point = ({ x, y }, height) => [x, height, -y];
  const hole = [...inner].reverse();
  const flat = [...outer, ...hole];
  for (const [a, b, c] of ShapeUtils.triangulateShape([...outer], [[...hole]])) {
    face([point(flat[a], high), point(flat[b], high), point(flat[c], high)], [[0, 1, 0]]);
    face([point(flat[c], low), point(flat[b], low), point(flat[a], low)], [[0, -1, 0]]);
  }
  for (const loop of [outer, hole]) {
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      const normal = new Vector2(q.y - p.y, p.x - q.x).normalize();
      face([point(p, low), point(q, low), point(q, high), point(p, high)], [[normal.x, 0, -normal.y]]);
    });
  }
}

hub();
revolve([[48, 28], [OUTER_RADIUS, 19], [OUTER_RADIUS, 23], [53, 32], [53, 40], [46, 40], [46, 30]]);
for (let i = 0; i < VANES; i++) vane((i / VANES) * 2 * Math.PI);

const document = new Document();
document.getRoot().getAsset().generator = 'koowayy assets/tools/build-impeller.mjs';
const buffer = document.createBuffer();
const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
const primitive = document
  .createPrimitive()
  .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
  .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
  .setIndices(accessor('SCALAR', new Uint16Array(indices)))
  .setMaterial(
    document
      .createMaterial('bronze')
      .setBaseColorFactor([0.55, 0.33, 0.13, 1])
      .setMetallicFactor(0.9)
      .setRoughnessFactor(0.4),
  );
const mesh = document.createMesh('impeller').addPrimitive(primitive);
document.createScene('impeller').addChild(document.createNode('impeller').setMesh(mesh));

const glb = await new NodeIO().writeBinary(document);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const directory = new URL('../approved/', import.meta.url);
const REPOSITORY = 'https://github.com/Laymer/koowayy/blob/main/assets';
const record = {
  id: 'fc40d91c-9c31-45c5-9296-c134ab94b903',
  approvalStatus: 'APPROVED',
  originalFilename: 'build-impeller.mjs',
  sourceUrl: `${REPOSITORY}/tools/build-impeller.mjs`,
  author: 'koowayy project',
  licenceId: 'LicenseRef-koowayy-original',
  licenceUrl: `${REPOSITORY}/README.md#licences`,
  acquiredOn: '2026-12-26',
  originalSha256: sha256(readFileSync(new URL(import.meta.url))),
  processedSha256: sha256(glb),
  triangleCount: indices.length / 3,
  lengthMm: 200,
  widthMm: 200,
  heightMm: 42,
  normalization: { units: 'm', upAxis: 'Y', origin: 'Centre of the hub underside. The axis is Y.' },
  processingHistory: [
    'Modelled from scratch by build-impeller.mjs, without any downloaded geometry.',
    'Exported as a self-contained GLB with one mesh and one material.',
  ],
};
writeFileSync(new URL('closed-impeller-200.glb', directory), glb);
writeFileSync(new URL('closed-impeller-200.model.json', directory), `${JSON.stringify(record, null, 2)}\n`);
console.log(`${record.triangleCount} triangles, ${glb.byteLength} bytes`);
