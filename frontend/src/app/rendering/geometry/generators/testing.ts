import { expect } from 'vitest';
import { BufferGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { DetailLevel, ResolvedGeometry } from '../geometry-provider';
import { ProceduralGeometryProvider } from './index';

/** Helpers for generator tests. Never import this file in application code. */

const provider = new ProceduralGeometryProvider();

export function generate(
  generator: string,
  parameters: Record<string, unknown>,
  { level = 4, version = 1 }: { level?: DetailLevel; version?: number } = {},
): Promise<ResolvedGeometry> {
  return provider.resolve({ type: 'GENERATED', generator, version, parameters }, level);
}

export function geometryOf(resolved: ResolvedGeometry): BufferGeometry {
  const geometry = resolved.primitives[0]?.geometry;
  if (!geometry) throw new Error('missing geometry');
  return geometry;
}

/** Corners of the bounding box in millimetres. */
export function boundsMm({ bounds }: ResolvedGeometry): { min: number[]; max: number[] } {
  return {
    min: bounds.min.clone().multiplyScalar(1000).toArray(),
    max: bounds.max.clone().multiplyScalar(1000).toArray(),
  };
}

function triangles(geometry: BufferGeometry): [Vector3, Vector3, Vector3, number[]][] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!index) throw new Error('missing index');
  return Array.from({ length: index.count / 3 }, (_, i) => {
    const ids = [0, 1, 2].map((offset) => index.getX(i * 3 + offset));
    const [a, b, c] = ids.map((id) => new Vector3().fromBufferAttribute(position, id));
    if (!a || !b || !c) throw new Error('invalid triangle');
    return [a, b, c, ids];
  });
}

/** Signed volume in cubic millimetres. Holes in the surface or wrong winding falsify it. */
export function volumeMm3(geometry: BufferGeometry): number {
  return triangles(geometry).reduce((sum, [a, b, c]) => sum + a.dot(b.cross(c)) / 6, 0) * 1e9;
}

/** Fails unless positions are finite, indices valid and normals unit length, facing outward. */
export function expectSoundMesh(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
  let highest = 0;
  let worstLength = 0;
  let worstAlignment = 1;
  for (const [a, b, c, ids] of triangles(geometry)) {
    const face = b.sub(a).cross(c.sub(a));
    if (face.length() < 1e-14) continue;
    face.normalize();
    for (const id of ids) {
      highest = Math.max(highest, id);
      const shading = new Vector3().fromBufferAttribute(normal, id);
      worstLength = Math.max(worstLength, Math.abs(shading.length() - 1));
      worstAlignment = Math.min(worstAlignment, shading.dot(face));
    }
  }
  expect(highest).toBeLessThan(position.count);
  expect(worstLength).toBeLessThan(1e-4);
  expect(worstAlignment).toBeGreaterThan(0.7);
}

/** Every edge must belong to two triangles with opposite directions, compared by position. */
export function expectClosed(geometry: BufferGeometry): void {
  const key = (p: Vector3) =>
    p
      .toArray()
      .map((v) => Math.round(v * 1e6))
      .join();
  const edges = new Map<string, number>();
  for (const corners of triangles(geometry)) {
    const keys = corners.slice(0, 3).map((corner) => key(corner as Vector3));
    if (new Set(keys).size < 3) continue;
    keys.forEach((from, i) => {
      const to = keys[(i + 1) % 3] ?? '';
      const [edge, direction] = from < to ? [`${from}|${to}`, 1] : [`${to}|${from}`, -1];
      edges.set(edge, (edges.get(edge) ?? 0) + direction);
    });
  }
  expect([...edges.values()].filter((balance) => balance !== 0)).toHaveLength(0);
}

/** Whether a ray from a point (in millimetres) hits the geometry. */
export function rayHits(
  geometry: BufferGeometry,
  originMm: readonly [number, number, number],
  direction: readonly [number, number, number],
): boolean {
  const origin = new Vector3(...originMm).multiplyScalar(0.001);
  const ray = new Raycaster(origin, new Vector3(...direction).normalize());
  return ray.intersectObject(new Mesh(geometry, new MeshBasicMaterial())).length > 0;
}

/** Metal that the thread grooves remove from a shank, in cubic millimetres. */
export function grooveVolumeMm3(
  diameterMm: number,
  pitchMm: number,
  threadLengthMm: number,
): number {
  const depth = 0.54 * pitchMm;
  return Math.PI * threadLengthMm * ((diameterMm / 2) * depth - depth ** 2 / 3);
}
