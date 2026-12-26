import { Vector2 } from 'three';
import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { circle, Outline, prism } from './prism';
import { band, face, SmoothOutline } from './pipework-surfaces';
import { combine } from './solids';

interface BoltPattern {
  readonly outerDiameterMm: number;
  readonly boltCircleDiameterMm: number;
  readonly boltHoleCount: number;
  readonly boltHoleDiameterMm: number;
}

/** Outlines of the bolt holes. Hole 0 lies on +X. */
function boltHoles(p: BoltPattern, segments: number): SmoothOutline[] {
  const ring = p.boltCircleDiameterMm / 2;
  const hole = p.boltHoleDiameterMm / 2;
  requireThat(ring + hole < p.outerDiameterMm / 2, 'bolt holes cross the outer edge');
  requireThat(
    p.boltHoleCount === 1 || ring * Math.sin(Math.PI / p.boltHoleCount) > hole,
    'bolt holes overlap',
  );
  // Equal hole polygons would have corners on common lines, which triangulate into slivers without
  // area. Turning every polygon by a different part of a facet avoids that.
  const facets = Math.max(segments / 2, 12);
  const origin = new Vector2();
  return Array.from({ length: p.boltHoleCount }, (_, i) => {
    const { points, normals } = smoothCircle(hole, facets);
    const twist = ((0.2 + i * 0.618) % 1) * ((2 * Math.PI) / facets);
    const center = new Vector2(ring, 0).rotateAround(origin, (i / p.boltHoleCount) * 2 * Math.PI);
    return {
      points: points.map((point) => point.clone().rotateAround(origin, twist).add(center)),
      normals: normals.map((normal) => normal.clone().rotateAround(origin, twist)),
    };
  });
}

function smoothCircle(radius: number, segments: number): SmoothOutline {
  const { points, normals = [] }: Outline = circle(radius, segments);
  return { points, normals };
}

/** Weld-neck flange with a raised face at Y = 0. The tapered hub points down. */
export const weldNeckFlange: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'boreDiameterMm',
    'thicknessMm',
    'boltCircleDiameterMm',
    'boltHoleCount',
    'boltHoleDiameterMm',
    'raisedFaceDiameterMm',
    'raisedFaceHeightMm',
    'neckDiameterMm',
    'hubDiameterMm',
    'hubLengthMm',
  ]);
  const segments = circleSegments(level);
  const holes = boltHoles(p, segments);
  const innermost = p.boltCircleDiameterMm - p.boltHoleDiameterMm;
  requireThat(p.boreDiameterMm < p.neckDiameterMm, 'the bore is wider than the neck');
  requireThat(p.neckDiameterMm <= p.hubDiameterMm, 'the neck is wider than the hub');
  requireThat(p.hubDiameterMm < innermost, 'bolt holes cross the hub');
  requireThat(p.boreDiameterMm < p.raisedFaceDiameterMm, 'the bore is wider than the raised face');
  requireThat(p.raisedFaceDiameterMm < innermost, 'bolt holes cross the raised face');
  requireThat(p.raisedFaceHeightMm < p.thicknessMm, 'the raised face is thicker than the flange');

  const outer = smoothCircle(p.outerDiameterMm / 2, segments * 2);
  const [bore, raised, hub, neck] = [
    p.boreDiameterMm,
    p.raisedFaceDiameterMm,
    p.hubDiameterMm,
    p.neckDiameterMm,
  ].map((diameter) => smoothCircle(diameter / 2, segments)) as [
    SmoothOutline,
    SmoothOutline,
    SmoothOutline,
    SmoothOutline,
  ];
  const bolting = -p.raisedFaceHeightMm;
  const back = -p.thicknessMm;
  const end = back - p.hubLengthMm;
  return {
    geometry: fromMillimetres(
      combine([
        band(bore, end, neck, end),
        band(neck, end, hub, back),
        face(outer.points, [hub, ...holes], back, false),
        band(outer, back, outer, bolting),
        face(outer.points, [raised, ...holes], bolting, true),
        band(raised, bolting, raised, 0),
        band(raised, 0, bore, 0),
        band(bore, 0, bore, end),
        ...holes.map((hole) => band(hole, bolting, hole, back)),
      ]),
    ),
    attachments: [axisAttachment('face', 0, true), axisAttachment('pipe', end, false)],
  };
};

/** Flange without a bore. The sealing face is at Y = 0 and points to +Y. */
export const blindFlange: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'thicknessMm',
    'boltCircleDiameterMm',
    'boltHoleCount',
    'boltHoleDiameterMm',
  ]);
  const segments = circleSegments(level);
  return {
    geometry: fromMillimetres(
      prism(circle(p.outerDiameterMm / 2, segments * 2), boltHoles(p, segments), -p.thicknessMm, 0),
    ),
    attachments: [axisAttachment('face', 0, true)],
  };
};
