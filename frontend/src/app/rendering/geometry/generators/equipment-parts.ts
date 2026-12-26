import { BufferGeometry, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { AttachmentPoint, DetailLevel } from '../geometry-provider';
import { circleSegments } from './generator';
import { requireThat } from './parameters';
import { circle, Outline, prism } from './prism';
import { ProfilePoint, revolve, Y_TO_X } from './solids';

/** Building blocks shared by the equipment generators. All lengths are millimetres. */

type Triple = readonly [number, number, number];

export function attachment(name: string, positionMm: Triple, direction: Triple): AttachmentPoint {
  return {
    name,
    position: new Vector3(...positionMm).multiplyScalar(0.001),
    direction: new Vector3(...direction),
  };
}

/** Segments of small circles such as bolt holes. */
export function smallCircleSegments(level: DetailLevel): number {
  return Math.max(circleSegments(level) / 4, 8);
}

/** Straight edges that approximate a quarter of a curved profile. */
export function quarterSteps(level: DetailLevel): number {
  return level >= 4 ? 6 : level === 3 ? 4 : 3;
}

/**
 * Part of an ellipse as profile points, from one direction of its normal to another. Even steps of
 * the normal keep flat ellipses smooth. 0° points away from the axis and 90° up.
 */
export function arc(
  [centerRadius, centerY]: ProfilePoint,
  [a, b]: readonly [number, number],
  fromDegrees: number,
  toDegrees: number,
  steps: number,
): ProfilePoint[] {
  const snap = (value: number) => (Math.abs(value) < 1e-12 ? 0 : value);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((fromDegrees + ((toDegrees - fromDegrees) * i) / steps) * Math.PI) / 180;
    const cos = snap(Math.cos(angle));
    const sin = snap(Math.sin(angle));
    const length = Math.hypot(a * cos, b * sin);
    return [centerRadius + (a * a * cos) / length, centerY + (b * b * sin) / length] as const;
  });
}

/**
 * Solid of revolution that is also shaded smoothly along its profile wherever neighbouring edges
 * differ by less than the crease angle.
 */
export function lathe(
  profile: readonly ProfilePoint[],
  segments: number,
  creaseDegrees = 40,
): BufferGeometry {
  const geometry = revolve(profile, segments);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const original = Array.from({ length: normal.count }, (_, i) =>
    new Vector3().fromBufferAttribute(normal, i),
  );
  const shared = new Map<string, Vector3[]>();
  const keys = original.map((direction, i) => {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => Math.round(value * 1e3))
      .join();
    const directions = shared.get(key);
    if (directions) directions.push(direction);
    else shared.set(key, [direction]);
    return key;
  });
  const limit = Math.cos((creaseDegrees * Math.PI) / 180);
  original.forEach((direction, i) => {
    const sum = new Vector3();
    for (const other of shared.get(keys[i] ?? '') ?? []) {
      if (other.dot(direction) > limit) sum.add(other);
    }
    sum.normalize();
    normal.setXYZ(i, sum.x, sum.y, sum.z);
  });
  return geometry;
}

/**
 * Straight solid along X with a cross-section given as [Y, Z] points, in either direction.
 */
export function extrudeX(
  section: readonly (readonly [number, number])[],
  x0: number,
  x1: number,
): BufferGeometry {
  const points = section.map(([y, z]) => sectionPoint(y, z));
  if (ShapeUtils.isClockWise(points)) points.reverse();
  return prism({ points }, [], x0, x1).applyMatrix4(Y_TO_X);
}

/** Point of an outline that `Y_TO_X` moves to the given Y and Z. */
export function sectionPoint(y: number, z: number): Vector2 {
  return new Vector2(-y, -z);
}

/** Rectangle with rounded, smoothly shaded corners. */
export function roundedRectangle(
  length: number,
  width: number,
  radius: number,
  steps: number,
  center = new Vector2(),
): Outline {
  const points: Vector2[] = [];
  const normals: Vector2[] = [];
  [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].forEach(([x = 0, y = 0], corner) => {
    const middle = new Vector2(x * (length / 2 - radius), y * (width / 2 - radius)).add(center);
    for (let i = 0; i <= steps; i++) {
      const angle = ((corner + i / steps) * Math.PI) / 2;
      const normal = new Vector2(Math.cos(angle), Math.sin(angle));
      normals.push(normal);
      points.push(normal.clone().multiplyScalar(radius).add(middle));
    }
  });
  return { points, normals };
}

/**
 * One of several round holes in a plate. Each hole starts its polygon at a different angle, because
 * the triangulation leaves slivers with a random orientation between corners on a common line.
 */
export function drilledHole(
  radius: number,
  segments: number,
  center: Vector2,
  index: number,
): Outline {
  const { points, normals = [] } = circle(radius, segments);
  const phase = 0.1 + 0.37 * index;
  const turn = (point: Vector2) => point.clone().rotateAround(new Vector2(), phase);
  return { points: points.map((point) => turn(point).add(center)), normals: normals.map(turn) };
}

/** Flange that is cast onto a component. */
export interface CastFlange {
  /** Prefix of error messages, such as "inlet". */
  readonly name: string;
  readonly outerRadius: number;
  readonly boreRadius: number;
  readonly thickness: number;
  readonly boltCircleRadius: number;
  readonly boltHoleCount: number;
  readonly boltHoleRadius: number;
}

/** Radii of the pipe behind a flange. It keeps clear of both the bore and the bolt holes. */
export interface Neck {
  /** Slightly wider than the bore, so that the two surfaces never coincide. */
  readonly inner: number;
  readonly outer: number;
}

const MAX_EDGE_SEGMENTS = 1024;

/** Segments of the outer edge. Holes close to it need more, because a polygon cuts corners. */
function edgeSegments(flange: CastFlange, minimum: number): number {
  const reach = flange.boltCircleRadius + flange.boltHoleRadius;
  let segments = minimum;
  while (
    segments <= MAX_EDGE_SEGMENTS &&
    flange.outerRadius * Math.cos(Math.PI / segments) <= reach
  ) {
    segments *= 2;
  }
  return segments;
}

/** Validates a flange and fits its neck, which must also be narrower than the body behind it. */
export function neckOf(flange: CastFlange, bodyRadius: number): Neck {
  const { name, boreRadius, boltCircleRadius: ring, boltHoleRadius: hole } = flange;
  requireThat(
    edgeSegments(flange, 4) <= MAX_EDGE_SEGMENTS,
    `${name} bolt holes cross the outer edge`,
  );
  requireThat(ring - hole > boreRadius, `${name} bolt holes cross the bore`);
  requireThat(
    flange.boltHoleCount === 1 || ring * Math.sin(Math.PI / flange.boltHoleCount) > hole,
    `${name} bolt holes overlap`,
  );
  requireThat(boreRadius < bodyRadius, `the ${name} bore is wider than the body`);
  const outer = (boreRadius + Math.min(ring - hole, bodyRadius)) / 2;
  return { inner: boreRadius + 0.3 * (outer - boreRadius), outer };
}

/** Flange plate along Y with an open bore and open bolt holes. Hole 0 lies at the given angle. */
export function flangePlate(
  flange: CastFlange,
  bottom: number,
  level: DetailLevel,
  firstHoleDegrees = 0,
): BufferGeometry {
  const segments = circleSegments(level);
  const holes = Array.from({ length: flange.boltHoleCount }, (_, i) => {
    const angle = (firstHoleDegrees / 360 + i / flange.boltHoleCount) * 2 * Math.PI;
    const center = new Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(
      flange.boltCircleRadius,
    );
    return drilledHole(flange.boltHoleRadius, smallCircleSegments(level), center, i);
  });
  return prism(
    circle(flange.outerRadius, edgeSegments(flange, segments)),
    [circle(flange.boreRadius, segments), ...holes],
    bottom,
    bottom + flange.thickness,
  );
}

/** Turns a solid built along +Y so that it runs along +X at the given height. */
export function alongX(solid: BufferGeometry, axisHeight: number): BufferGeometry {
  return solid.applyMatrix4(new Matrix4().makeTranslation(0, axisHeight, 0).multiply(Y_TO_X));
}
