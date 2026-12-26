import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { prism } from './prism';

/** Joins solids into one geometry and disposes the originals. */
export function combine(solids: readonly BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries([...solids]);
  solids.forEach((solid) => {
    solid.dispose();
  });
  return merged;
}

/** Point of a cross-section: distance from the Y axis, and height. */
export type ProfilePoint = readonly [radius: number, y: number];

/**
 * Solid of revolution around the Y axis.
 *
 * The profile is a closed polygon, counterclockwise with the radius to the right and Y up. Edges on
 * the axis are allowed and create no surface. Each edge is flat along the profile and smooth around
 * the axis, so approximate a curved profile with several short edges.
 */
export function revolve(profile: readonly ProfilePoint[], segments: number): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  profile.forEach(([r0, y0], i) => {
    const [r1, y1] = profile[(i + 1) % profile.length] ?? [0, 0];
    if (r0 === 0 && r1 === 0) return;
    const length = Math.hypot(r1 - r0, y1 - y0);
    if (length === 0) return;
    const outward = (y1 - y0) / length;
    const upward = (r0 - r1) / length;
    const base = positions.length / 3;
    for (let s = 0; s <= segments; s++) {
      const angle = (s / segments) * 2 * Math.PI;
      const cos = Math.cos(angle);
      const sin = -Math.sin(angle);
      positions.push(r0 * cos, y0, r0 * sin, r1 * cos, y1, r1 * sin);
      normals.push(outward * cos, upward, outward * sin, outward * cos, upward, outward * sin);
      if (s === segments) continue;
      const a = base + s * 2;
      // A radius of zero collapses one triangle of the quad.
      if (r0 > 0) indices.push(a, a + 2, a + 1);
      if (r1 > 0) indices.push(a + 2, a + 3, a + 1);
    }
  });

  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}

/** Box between two corners. */
export function box(
  [x0, y0, z0]: readonly [number, number, number],
  [x1, y1, z1]: readonly [number, number, number],
): BufferGeometry {
  const points = [
    new Vector2(x0, -z1),
    new Vector2(x1, -z1),
    new Vector2(x1, -z0),
    new Vector2(x0, -z0),
  ];
  return prism({ points }, [], y0, y1);
}

/** Rotation that turns a solid built along +Y so that it runs along +X. +X becomes −Y. */
export const Y_TO_X = new Matrix4().makeRotationZ(-Math.PI / 2);

/** Rotation that turns a solid built along +Y so that it runs along +Z. +Z becomes −Y. */
export const Y_TO_Z = new Matrix4().makeRotationX(Math.PI / 2);
