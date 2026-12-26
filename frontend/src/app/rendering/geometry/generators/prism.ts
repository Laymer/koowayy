import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';

/**
 * Closed outline seen from above (+Y). A point (x, y) of the outline lies at X = x and Z = −y, so
 * that counterclockwise angles equal rotations about +Y.
 */
export interface Outline {
  readonly points: readonly Vector2[];
  /** Outward normal per point for curved outlines. Without it, each side is flat. */
  readonly normals?: readonly Vector2[];
}

export function circle(radius: number, segments: number, center = new Vector2()): Outline {
  const normals = Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * 2 * Math.PI;
    return new Vector2(Math.cos(angle), Math.sin(angle));
  });
  return { normals, points: normals.map((n) => n.clone().multiplyScalar(radius).add(center)) };
}

/** Regular hexagon with corners on the X axis. */
export function hexagon(acrossFlats: number): Outline {
  return { points: circle(acrossFlats / Math.sqrt(3), 6).points };
}

/** Straight solid between two heights, with optional through holes. Holes must not overlap. */
export function prism(
  outline: Outline,
  holes: readonly Outline[],
  bottom: number,
  top: number,
): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const vertex = (point: Vector2, y: number, nx: number, ny: number, nz: number) => {
    positions.push(point.x, y, -point.y);
    normals.push(nx, ny, nz);
    return positions.length / 3 - 1;
  };

  // triangulateShape needs counterclockwise contours and clockwise holes.
  const contours = [outline.points, ...holes.map(({ points }) => [...points].reverse())];
  const [contour = [], ...holeContours] = contours.map((points) => [...points]);
  const triangles = ShapeUtils.triangulateShape(contour, holeContours);
  for (const up of [true, false]) {
    const ids = [contour, ...holeContours]
      .flat()
      .map((point) => vertex(point, up ? top : bottom, 0, up ? 1 : -1, 0));
    for (const triangle of triangles) {
      const corners = triangle.map((i) => ids[i] ?? 0);
      indices.push(...(up ? corners : corners.reverse()));
    }
  }

  const addWall = ({ points, normals: smooth }: Outline, inward: boolean) => {
    const sign = inward ? -1 : 1;
    points.forEach((from, i) => {
      const next = (i + 1) % points.length;
      const to = points[next] ?? from;
      const flat = new Vector2(to.y - from.y, from.x - to.x).normalize();
      const fromNormal = smooth?.[i] ?? flat;
      const toNormal = smooth?.[next] ?? flat;
      const a = vertex(from, bottom, sign * fromNormal.x, 0, -sign * fromNormal.y);
      const b = vertex(to, bottom, sign * toNormal.x, 0, -sign * toNormal.y);
      const c = vertex(to, top, sign * toNormal.x, 0, -sign * toNormal.y);
      const d = vertex(from, top, sign * fromNormal.x, 0, -sign * fromNormal.y);
      indices.push(...(inward ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    });
  };
  addWall(outline, false);
  holes.forEach((hole) => {
    addWall(hole, true);
  });

  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}
