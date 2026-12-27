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
 * the axis, so approximate a curved profile with several short edges. Half turns require a convex
 * profile for the two cut faces and occupy the negative Z half-space.
 */
export function revolve(
  profile: readonly ProfilePoint[],
  segments: number,
  sweepDegrees: 180 | 360 = 360,
): BufferGeometry {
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
      const angle = (s / segments) * (sweepDegrees === 180 ? Math.PI : 2 * Math.PI);
      const cos = Math.cos(angle);
      const sin = sweepDegrees === 180 && s === segments ? 0 : -Math.sin(angle);
      positions.push(r0 * cos, y0, r0 * sin, r1 * cos, y1, r1 * sin);
      normals.push(outward * cos, upward, outward * sin, outward * cos, upward, outward * sin);
      if (s === segments) continue;
      const a = base + s * 2;
      // A radius of zero collapses one triangle of the quad.
      if (r0 > 0) indices.push(a, a + 2, a + 1);
      if (r1 > 0) indices.push(a + 2, a + 3, a + 1);
    }
  });

  if (sweepDegrees === 180) {
    // Both cut faces point towards +Z. Reverse the winding on the mirrored side.
    for (const sign of [1, -1]) {
      const base = positions.length / 3;
      for (const [radius, y] of sign === 1 ? profile : [...profile].reverse()) {
        positions.push(sign * radius, y, 0);
        normals.push(0, 0, 1);
      }
      for (let i = 1; i < profile.length - 1; i++) indices.push(base, base + i, base + i + 1);
    }
  }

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
