import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three';
import { Outline } from './prism';

/**
 * Open surfaces from which the pipework generators assemble closed solids. They join without gaps
 * when neighbouring surfaces are built from the same outline points.
 *
 * Outlines follow the convention of `prism`: (x, y) lies at X = x and Z = −y.
 */

/** Outline with a normal for each point. */
export type SmoothOutline = Required<Outline>;

export interface Vertex {
  readonly position: Vector3;
  readonly normal: Vector3;
}

/**
 * Surface through rows of equally many vertices. It faces the viewer when the vertices of a row run
 * to the right and the rows follow each other upwards. Closed rows return to their first vertex.
 */
export function ruled(rows: readonly (readonly Vertex[])[], closed = true): BufferGeometry {
  const columns = rows[0]?.length ?? 0;
  const vertices = rows.flat();
  const indices: number[] = [];
  for (let row = 0; row < rows.length - 1; row++) {
    for (let column = 0; column < (closed ? columns : columns - 1); column++) {
      const a = row * columns + column;
      const b = row * columns + ((column + 1) % columns);
      indices.push(a, b, a + columns, b, b + columns, a + columns);
    }
  }
  return new BufferGeometry()
    .setAttribute(
      'position',
      new Float32BufferAttribute(
        vertices.flatMap((v) => v.position.toArray()),
        3,
      ),
    )
    .setAttribute(
      'normal',
      new Float32BufferAttribute(
        vertices.flatMap((v) => v.normal.toArray()),
        3,
      ),
    )
    .setIndex(indices);
}

/**
 * Wall, cone or flat ring between two outlines with equally many points. With counterclockwise
 * outlines it faces away from the axis when going up, towards the axis when going down, down when
 * going outwards and up when going inwards.
 */
export function band(
  from: SmoothOutline,
  fromY: number,
  to: SmoothOutline,
  toY: number,
  closed = true,
): BufferGeometry {
  const row = ({ points }: SmoothOutline, y: number) =>
    points.map((point, i): Vertex => {
      const radial = from.normals[i] ?? new Vector2();
      const outwards = (to.points[i] ?? point).clone().sub(from.points[i] ?? point);
      const slope = outwards.dot(radial);
      const rise = toY - fromY;
      return {
        position: new Vector3(point.x, y, -point.y),
        normal: new Vector3(radial.x * rise, -slope, -radial.y * rise).normalize(),
      };
    });
  return ruled([row(from, fromY), row(to, toY)], closed);
}

/** Flat horizontal face with holes. The contour and the holes are counterclockwise. */
export function face(
  contour: readonly Vector2[],
  holes: readonly Outline[],
  y: number,
  up: boolean,
): BufferGeometry {
  const outer = [...contour];
  const inner = holes.map(({ points }) => [...points].reverse());
  const triangles = ShapeUtils.triangulateShape(outer, inner);
  const points = [outer, ...inner].flat();
  return new BufferGeometry()
    .setAttribute(
      'position',
      new Float32BufferAttribute(
        points.flatMap((point) => [point.x, y, -point.y]),
        3,
      ),
    )
    .setAttribute(
      'normal',
      new Float32BufferAttribute(
        points.flatMap(() => [0, up ? 1 : -1, 0]),
        3,
      ),
    )
    .setIndex(triangles.flatMap((corners) => (up ? corners : [...corners].reverse())));
}

/**
 * Part of a circle around the origin, in radians. Counterclockwise arcs bulge out of the solid and
 * clockwise arcs are hollows, so their normals point to the centre.
 */
export function arc(radius: number, from: number, to: number, steps: number): SmoothOutline {
  const directions = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return new Vector2(Math.cos(angle), Math.sin(angle));
  });
  return {
    points: directions.map((direction) => direction.clone().multiplyScalar(radius)),
    normals: directions.map((direction) => direction.clone().multiplyScalar(to > from ? 1 : -1)),
  };
}

/**
 * Even number of steps for an arc, at least as fine as a full circle with the given segments. The
 * arc therefore has a point in its middle at every detail level.
 */
export function arcSteps(angle: number, segments: number): number {
  return 2 * Math.max(1, Math.ceil((angle / (2 * Math.PI)) * (segments / 2) - 1e-9));
}

/** Straight, flat sides through a series of points of a counterclockwise contour. */
export function sides(...points: readonly Vector2[]): SmoothOutline[] {
  return points.slice(1).map((to, i) => {
    const from = points[i] ?? to;
    const normal = new Vector2(to.y - from.y, from.x - to.x).normalize();
    return { points: [from, to], normals: [normal, normal] };
  });
}

export function firstPoint({ points }: Outline): Vector2 {
  const point = points[0];
  if (!point) throw new Error('empty outline');
  return point;
}

export function lastPoint({ points }: Outline): Vector2 {
  const point = points.at(-1);
  if (!point) throw new Error('empty outline');
  return point;
}
