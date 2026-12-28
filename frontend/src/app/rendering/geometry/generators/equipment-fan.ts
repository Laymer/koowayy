import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { DetailLevel } from '../geometry-provider';
import { lathe } from './equipment-parts';
import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { combine, ProfilePoint } from './solids';

/** Largest difference of the pitch between the hub and the tip, in radians. */
const MAX_TWIST = (40 * Math.PI) / 180;

/** Two opposite points on the sides of a blade. */
interface Rib {
  readonly lower: Vector3;
  readonly upper: Vector3;
  /** Normal of the upper side, opposite to that of the lower side. */
  readonly up: Vector3;
}

type Corners = readonly [Vector3, Vector3, Vector3, Vector3];

function pairs<T>(items: readonly T[]): (readonly [T, T])[] {
  return items.slice(1).map((item, i) => [items[i] ?? item, item] as const);
}

/**
 * Closed solid through cross-sections from the root to the tip, each with the same number of ribs
 * from the leading to the trailing edge. Both sides are shaded smoothly.
 */
function loft(sections: readonly (readonly Rib[])[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const face = (corners: Corners, smooth?: Corners) => {
    const [a, b, c, d] = corners;
    const flat = c.clone().sub(a).cross(d.clone().sub(b)).normalize();
    const base = positions.length / 3;
    corners.forEach((corner, i) => {
      positions.push(...corner.toArray());
      normals.push(...(smooth?.[i] ?? flat).toArray());
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const end = (section: readonly Rib[], outward: boolean) => {
    for (const [from, to] of pairs(section)) {
      const [left, right] = outward ? [from, to] : [to, from];
      face([left.lower, left.upper, right.upper, right.lower]);
    }
  };
  sections.slice(0, 1).forEach((root) => {
    end(root, false);
  });
  for (const [section, next] of pairs(sections)) {
    const columns = pairs(section.map((rib, i) => [rib, next[i] ?? rib] as const));
    columns.forEach(([[a, b], [d, c]], i) => {
      const down = ({ up }: Rib) => up.clone().negate();
      // A twisted side is not flat. Both sides are folded along the same diagonal, because the folds
      // of a thin blade would otherwise cross each other.
      face([a.upper, d.upper, c.upper, b.upper], [a.up, d.up, c.up, b.up]);
      face([a.lower, b.lower, c.lower, d.lower], [down(a), down(b), down(c), down(d)]);
      if (i === 0) face([a.lower, a.upper, b.upper, b.lower]);
      if (i === columns.length - 1) face([d.upper, d.lower, c.lower, c.upper]);
    });
  }
  sections.slice(-1).forEach((tip) => {
    end(tip, true);
  });
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}

interface BladeSize {
  /** Radii of the ends of the blade, inside the hub and the ring. */
  readonly root: number;
  readonly tip: number;
  readonly bore: number;
  readonly height: number;
  readonly pitch: number;
  readonly count: number;
}

/** Twisted blade along +X. It lifts air towards +Y while it turns towards −Z, about +Y. */
function blade(size: BladeSize, level: DetailLevel): BufferGeometry {
  const { root, tip, bore, height, pitch, count } = size;
  const spacing = Math.sin(Math.PI / Math.max(count, 2));
  const thickness = Math.min(0.06 * height, 0.3 * root * spacing);
  const segments = level >= 4 ? 6 : level === 3 ? 3 : 1;
  const sections = Array.from({ length: segments + 1 }, (_, i) => {
    const radius = root * (tip / root) ** (i / segments);
    // The pitch of a propeller grows towards the hub. The coarsest level leaves out the twist.
    const propeller = Math.atan((Math.tan(pitch) * tip) / radius);
    const angle = level <= 2 ? pitch : Math.min(propeller, pitch + MAX_TWIST);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    // Neither the height of the hub, the next blade nor the bore may be crossed.
    const widest = Math.min(
      0.8 * radius * spacing,
      0.9 * Math.sqrt(radius ** 2 - (i === 0 ? bore : 0) ** 2),
    );
    const half = Math.min((0.42 * height) / sin, widest / cos);
    const point = (along: number, across: number) => {
      const z = along * half * cos - across * thickness * sin;
      const y = height / 2 + along * half * sin + across * thickness * cos;
      return new Vector3(Math.sqrt(radius ** 2 - z ** 2), y, z);
    };
    // The rib in the middle lets the ends follow the round hub and ring.
    return [-1, 0, 1].map((along) => ({
      lower: point(along, -0.5),
      upper: point(along, 0.5),
      up: new Vector3(0, cos, -sin),
    }));
  });
  return loft(sections);
}

/** Axial fan around Y with a ring around its blades. Blade 0 points to +X. */
export const fanRotor: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'hubDiameterMm',
    'boreDiameterMm',
    'heightMm',
    'ringThicknessMm',
    'bladePitchDegrees',
    'bladeCount',
  ]);
  const { heightMm: height, ringThicknessMm: ring } = p;
  const outer = p.outerDiameterMm / 2;
  const hub = p.hubDiameterMm / 2;
  const bore = p.boreDiameterMm / 2;
  requireThat(bore < hub, 'the bore is wider than the hub');
  requireThat(hub < 0.9 * (outer - ring), 'the hub leaves no room for the blades');
  requireThat(p.bladePitchDegrees < 90, 'the blades are steeper than the axis');

  const segments = circleSegments(level);
  const chamfer = level <= 2 ? 0 : 0.2 * Math.min(hub - bore, height);
  const hubProfile: ProfilePoint[] = [
    [bore, 0],
    [hub, 0],
    ...(chamfer === 0
      ? ([[hub, height]] as const)
      : ([
          [hub, height - chamfer],
          [hub - chamfer, height],
        ] as const)),
    [bore, height],
  ];
  // The ring is a polygon, so its outside is nearer to the axis between two corners.
  const tip = Math.min(outer - ring / 2, 0.998 * outer * Math.cos(Math.PI / segments));
  const first = blade(
    {
      root: (bore + hub) / 2,
      tip,
      bore,
      height,
      pitch: (p.bladePitchDegrees * Math.PI) / 180,
      count: p.bladeCount,
    },
    level,
  );
  const blades = Array.from({ length: p.bladeCount }, (_, i) =>
    first.clone().rotateY((i / p.bladeCount) * 2 * Math.PI),
  );
  first.dispose();
  return {
    geometry: fromMillimetres(
      combine([
        lathe(hubProfile, segments),
        lathe(
          [
            [outer - ring, 0],
            [outer, 0],
            [outer, height],
            [outer - ring, height],
          ],
          segments,
        ),
        ...blades,
      ]),
    ),
    attachments: [axisAttachment('shaft', 0, false)],
  };
};
