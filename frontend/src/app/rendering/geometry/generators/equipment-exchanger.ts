import { BufferGeometry, Matrix4, Vector2 } from 'three';
import { DetailLevel } from '../geometry-provider';
import { circleSegments, fromMillimetres, GeneratedPart, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { Outline, prism } from './prism';
import { box, combine, Y_TO_X, Y_TO_Z } from './solids';
import {
  attachment,
  drilledHole,
  quarterSteps,
  roundedRectangle,
  sectionPoint,
  smallCircleSegments,
} from './equipment-parts';

const PLATE_PARAMETERS = [
  'widthMm',
  'heightMm',
  'thicknessMm',
  'portDiameterMm',
  'portSpacingYMm',
  'portSpacingZMm',
] as const;

type PlateDimensions = Record<(typeof PLATE_PARAMETERS)[number], number>;

/** Centres of the four ports as [Y, Z]. */
function portCenters(p: PlateDimensions): [number, number][] {
  return [-1, 1].flatMap((y) =>
    [-1, 1].map((z): [number, number] => [
      p.heightMm / 2 + (y * p.portSpacingYMm) / 2,
      (z * p.portSpacingZMm) / 2,
    ]),
  );
}

function checkPorts(p: PlateDimensions): void {
  requireThat(
    p.portSpacingYMm + p.portDiameterMm < p.heightMm &&
      p.portSpacingZMm + p.portDiameterMm < p.widthMm,
    'the ports cross the edge of the plate',
  );
  requireThat(
    p.portSpacingYMm > p.portDiameterMm && p.portSpacingZMm > p.portDiameterMm,
    'the ports overlap',
  );
}

/** Upright plate with the four ports and further openings. */
function plate(
  p: PlateDimensions,
  openings: readonly Outline[],
  corner: number,
  level: DetailLevel,
): BufferGeometry {
  const ports = portCenters(p).map(([y, z], i) =>
    drilledHole(p.portDiameterMm / 2, circleSegments(level) / 2, sectionPoint(y, z), i),
  );
  return prism(
    roundedRectangle(
      p.heightMm,
      p.widthMm,
      corner,
      quarterSteps(level),
      sectionPoint(p.heightMm / 2, 0),
    ),
    [...ports, ...openings],
    0,
    p.thicknessMm,
  ).applyMatrix4(Y_TO_X);
}

function finish(p: PlateDimensions, solids: readonly BufferGeometry[]): GeneratedPart {
  return {
    geometry: fromMillimetres(combine(solids)),
    attachments: [
      attachment('front', [0, p.heightMm / 2, 0], [-1, 0, 0]),
      attachment('back', [p.thicknessMm, p.heightMm / 2, 0], [1, 0, 0]),
    ],
  };
}

/**
 * Two bars that rise from the edges to the centre. Their diamond section stands out on both sides
 * of the sheet, and its slanted faces catch the light.
 */
function chevron(
  thickness: number,
  height: number,
  halfHeight: number,
  { halfWidth, drop }: { readonly halfWidth: number; readonly drop: number },
): BufferGeometry[] {
  return [-1, 1].map((side) => {
    const points = [
      new Vector2(0.1 * thickness, 0),
      new Vector2(0.5 * thickness, -halfHeight),
      new Vector2(0.9 * thickness, 0),
      new Vector2(0.5 * thickness, halfHeight),
    ];
    const slope = (-side * drop) / halfWidth;
    // The bar runs along Z and is sheared, so that the two bars meet exactly at Z = 0.
    return prism({ points }, [], Math.min(side * halfWidth, 0), Math.max(side * halfWidth, 0))
      .applyMatrix4(Y_TO_Z)
      .applyMatrix4(
        new Matrix4().set(1, 0, 0, 0, 0, 1, slope, height + drop, 0, 0, 1, 0, 0, 0, 0, 1),
      );
  });
}

/** Plate with a field of chevron ribs between its ports. The coarsest level is flat. */
export const exchangerPlate: Generator = (parameters, level) => {
  const p = readParameters(parameters, PLATE_PARAMETERS);
  checkPorts(p);
  const corner = Math.min(0.05 * Math.min(p.widthMm, p.heightMm), p.portDiameterMm / 4);
  const margin = 0.06 * p.widthMm;
  const halfWidth = p.widthMm / 2 - margin;
  const fieldHeight = p.portSpacingYMm - p.portDiameterMm - 2 * margin;
  if (level <= 2 || fieldHeight < 4 * margin) return finish(p, [plate(p, [], corner, level)]);

  const bottom = (p.heightMm - fieldHeight) / 2;
  const top = bottom + fieldHeight;
  // The rim has the full thickness. The thin sheet and the ribs end inside it.
  const window: Outline = {
    points: [
      sectionPoint(bottom, -halfWidth),
      sectionPoint(top, -halfWidth),
      sectionPoint(top, halfWidth),
      sectionPoint(bottom, halfWidth),
    ],
  };
  const inset = margin / 2;
  const sheet = box(
    [0.4 * p.thicknessMm, bottom - inset, -halfWidth - inset],
    [0.6 * p.thicknessMm, top + inset, halfWidth + inset],
  );
  const drop = Math.min(0.5 * halfWidth, 0.3 * fieldHeight);
  const ribCount = level >= 4 ? 14 : 7;
  const pitch = (fieldHeight - drop) / ribCount;
  const ribs = Array.from({ length: ribCount }, (_, i) =>
    chevron(p.thicknessMm, bottom + (i + 0.5) * pitch, Math.min(0.45 * pitch, 2 * p.thicknessMm), {
      halfWidth: halfWidth + inset,
      drop,
    }),
  ).flat();
  return finish(p, [plate(p, [window], corner, level), sheet, ...ribs]);
};

/**
 * Flat end plate. The centres of the rod holes lie one hole diameter from the vertical edges, at
 * the heights (i + 1/2) × height / count.
 */
export const exchangerFrame: Generator = (parameters, level) => {
  const p = readParameters(parameters, [...PLATE_PARAMETERS, 'rodHoleDiameterMm', 'rodHoleCount']);
  checkPorts(p);
  const diameter = p.rodHoleDiameterMm;
  requireThat(3 * diameter < p.widthMm, 'the rod holes are too wide for the plate');
  requireThat(diameter * p.rodHoleCount < p.heightMm, 'the rod holes overlap');
  const centers = [-1, 1].flatMap((side) =>
    Array.from({ length: p.rodHoleCount }, (_, i): [number, number] => [
      ((i + 0.5) * p.heightMm) / p.rodHoleCount,
      side * (p.widthMm / 2 - diameter),
    ]),
  );
  const clearance = (p.portDiameterMm + diameter) / 2;
  requireThat(
    portCenters(p).every(([y, z]) =>
      centers.every(([holeY, holeZ]) => Math.hypot(y - holeY, z - holeZ) > clearance),
    ),
    'the rod holes cross the ports',
  );
  const holes = centers.map(([y, z], i) =>
    drilledHole(diameter / 2, smallCircleSegments(level), sectionPoint(y, z), i + 4),
  );
  const corner = Math.min(
    0.02 * Math.min(p.widthMm, p.heightMm),
    diameter / 2,
    p.portDiameterMm / 4,
  );
  return finish(p, [plate(p, holes, corner, level)]);
};
