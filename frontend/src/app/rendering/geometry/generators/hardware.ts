import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { DetailLevel } from '../geometry-provider';
import { circleSegments } from './generator';
import { ProfilePoint, revolve } from './solids';

const SIDES = 6;
const SEGMENTS_PER_SIDE = 4;
const CHAMFER_SLOPE = Math.tan(Math.PI / 6);
/** Longer threads stay smooth. Their turns are too small to see when the whole part is visible. */
const MAX_THREAD_TURNS = 40;

/** Detail that is only worth its triangles when a fastener fills a good part of the view. */
export function showsFastenerDetail(level: DetailLevel): boolean {
  return level === 4;
}

/**
 * Round shank along Y, with thread grooves in its lower part. The grooves are separate rings
 * rather than a helix, which looks the same at this size and keeps the solid closed.
 */
export function threadedShank(
  { diameter, pitch, threadLength }: { diameter: number; pitch: number; threadLength: number },
  bottom: number,
  top: number,
  level: DetailLevel,
): BufferGeometry {
  const radius = diameter / 2;
  const turns = Math.max(Math.round(threadLength / pitch), 1);
  const profile: ProfilePoint[] = [[0, bottom]];
  if (showsFastenerDetail(level) && turns <= MAX_THREAD_TURNS) {
    const root = radius - Math.min(0.54 * pitch, radius / 2);
    const step = threadLength / turns;
    profile.push([root, bottom]);
    for (let turn = 0; turn < turns; turn++) {
      profile.push([radius, bottom + (turn + 0.5) * step], [root, bottom + (turn + 1) * step]);
    }
    if (bottom + threadLength < top) profile.push([radius, bottom + threadLength], [radius, top]);
  } else {
    profile.push([radius, bottom], [radius, top]);
  }
  profile.push([0, top]);
  return revolve(profile, circleSegments(level) / 2);
}

type Ring = readonly Vector3[];
type NormalAt = (angle: number, side: number) => Vector3;

/**
 * Hexagonal head or nut with rounded-off corners. Corners lie on the X axis, as in hexagon().
 * `bore` is the diameter of a through hole, and `chamferBottom` treats the lower face as well.
 */
export function chamferedHexagon(
  acrossFlats: number,
  height: number,
  { bore = 0, chamferBottom = false }: { bore?: number; chamferBottom?: boolean } = {},
): BufferGeometry {
  const apothem = acrossFlats / 2;
  const count = SIDES * SEGMENTS_PER_SIDE;
  const faceRadius = Math.max(apothem * 0.95, (apothem + bore / 2) / 2);
  const cornerRadius = apothem / Math.cos(Math.PI / SIDES);
  const slope = Math.min(CHAMFER_SLOPE, height / 3 / (cornerRadius - faceRadius));

  // Points at equal distances along each side, so that the corners stay sharp.
  const outline = Array.from({ length: count }, (_, i) => {
    const side = Math.floor(i / SEGMENTS_PER_SIDE);
    const along = (i % SEGMENTS_PER_SIDE) / SEGMENTS_PER_SIDE;
    const [from, to] = [side, side + 1].map((corner) => (corner * 2 * Math.PI) / SIDES);
    const x = cornerRadius * ((1 - along) * Math.cos(from ?? 0) + along * Math.cos(to ?? 0));
    const y = cornerRadius * ((1 - along) * Math.sin(from ?? 0) + along * Math.sin(to ?? 0));
    return { angle: Math.atan2(y, x), radius: Math.hypot(x, y) };
  });
  const round = (radius: number, y: number): Ring =>
    outline.map(({ angle }) => new Vector3(radius * Math.cos(angle), y, -radius * Math.sin(angle)));
  const hexagonal = (y: (drop: number) => number): Ring =>
    outline.map(
      ({ angle, radius }) =>
        new Vector3(
          radius * Math.cos(angle),
          y((radius - faceRadius) * slope),
          -radius * Math.sin(angle),
        ),
    );

  const flatSide: NormalAt = (_, side) => {
    const angle = ((side + 0.5) * 2 * Math.PI) / SIDES;
    return new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  };
  const cone =
    (up: number): NormalAt =>
    (angle) =>
      new Vector3(slope * Math.cos(angle), up, -slope * Math.sin(angle)).normalize();
  const vertical =
    (up: number): NormalAt =>
    () =>
      new Vector3(0, up, 0);
  const inward: NormalAt = (angle) => new Vector3(-Math.cos(angle), 0, Math.sin(angle));

  // Walk around the cross-section: lower face, outside, upper face, bore.
  const lowerEdge = hexagonal((drop) => (chamferBottom ? drop : 0));
  const upperEdge = hexagonal((drop) => height - drop);
  const strips: [Ring, Ring, NormalAt][] = [
    ...(chamferBottom
      ? ([
          [round(bore / 2, 0), round(faceRadius, 0), vertical(-1)],
          [round(faceRadius, 0), lowerEdge, cone(-1)],
        ] satisfies [Ring, Ring, NormalAt][])
      : ([[round(bore / 2, 0), lowerEdge, vertical(-1)]] satisfies [Ring, Ring, NormalAt][])),
    [lowerEdge, upperEdge, flatSide],
    [upperEdge, round(faceRadius, height), cone(1)],
    [round(faceRadius, height), round(bore / 2, height), vertical(1)],
    ...(bore > 0
      ? ([[round(bore / 2, height), round(bore / 2, 0), inward]] satisfies [Ring, Ring, NormalAt][])
      : []),
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const [from, to, normalAt] of strips) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      const side = Math.floor(i / SEGMENTS_PER_SIDE);
      const base = positions.length / 3;
      for (const [ring, index] of [
        [from, i],
        [from, next],
        [to, next],
        [to, i],
      ] as const) {
        ring[index]?.toArray(positions, positions.length);
        normalAt(outline[index]?.angle ?? 0, side).toArray(normals, normals.length);
      }
      // A bore of zero collapses one edge, and with it one triangle.
      if (from[0]?.x !== 0) indices.push(base, base + 1, base + 2);
      if (to[0]?.x !== 0) indices.push(base, base + 2, base + 3);
    }
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}
