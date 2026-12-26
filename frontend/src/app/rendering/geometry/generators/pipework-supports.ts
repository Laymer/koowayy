import { BufferGeometry, Vector2, Vector3 } from 'three';
import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { circle } from './prism';
import {
  arc,
  arcSteps,
  band,
  face,
  firstPoint,
  lastPoint,
  sides,
  SmoothOutline,
} from './pipework-surfaces';
import { combine, Y_TO_X, Y_TO_Z } from './solids';

/** Both end faces of an extrusion. Each piece of the contour starts where the previous one ends. */
function ends(pieces: readonly SmoothOutline[], bottom: number, top: number): BufferGeometry[] {
  const contour = pieces.flatMap(({ points }) => points.slice(0, -1));
  return [face(contour, [], bottom, false), face(contour, [], top, true)];
}

function walls(pieces: readonly SmoothOutline[], bottom: number, top: number): BufferGeometry[] {
  return pieces.map((piece) => band(piece, bottom, piece, top, false));
}

/** Half the angle of the cradle, which holds a third of the circumference. */
const CRADLE = Math.PI / 3;

/** Saddle on a base plate, for a pipe along X. One cross-section, extruded along X. */
export const pipeSupport: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'pipeDiameterMm',
    'axisHeightMm',
    'widthMm',
    'lengthMm',
    'plateThicknessMm',
  ]);
  const plate = p.plateThicknessMm;
  const inner = p.pipeDiameterMm / 2;
  const outer = inner + plate;
  const half = p.widthMm / 2;
  requireThat(p.axisHeightMm - outer > plate, 'there is no room for a web below the pipe');
  requireThat(outer * Math.sin(CRADLE) <= half, 'the cradle is wider than the base plate');

  // The section is drawn around the pipe axis with x pointing down and y sideways, because Y_TO_X
  // turns +X into −Y. Angle 0 is therefore the lowest point of the pipe.
  const segments = circleSegments(level);
  const web = Math.asin(plate / 2 / outer);
  const outerSteps = arcSteps(CRADLE - web, segments);
  const right = arc(outer, web, CRADLE, outerSteps);
  const left = arc(outer, -CRADLE, -web, outerSteps);
  const cradle = arc(inner, CRADLE, -CRADLE, arcSteps(2 * CRADLE, segments));
  const floor = p.axisHeightMm;
  const pieces = [
    right,
    ...sides(lastPoint(right), firstPoint(cradle)),
    cradle,
    ...sides(lastPoint(cradle), firstPoint(left)),
    left,
    ...sides(
      lastPoint(left),
      new Vector2(floor - plate, -plate / 2),
      new Vector2(floor - plate, -half),
      new Vector2(floor, -half),
      new Vector2(floor, half),
      new Vector2(floor - plate, half),
      new Vector2(floor - plate, plate / 2),
      firstPoint(right),
    ),
  ];
  const from = -p.lengthMm / 2;
  const to = p.lengthMm / 2;
  return {
    geometry: fromMillimetres(
      combine([...ends(pieces, from, to), ...walls(pieces, from, to)])
        .applyMatrix4(Y_TO_X)
        .translate(0, p.axisHeightMm, 0),
    ),
    attachments: [
      axisAttachment('base', 0, false),
      axisAttachment('saddle', p.axisHeightMm - inner, true),
    ],
  };
};

/** Half of a two-part clamp around a pipe along Y, with its body on the +Z side. */
export const pipeClamp: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'innerDiameterMm',
    'widthMm',
    'thicknessMm',
    'earLengthMm',
    'boltHoleDiameterMm',
  ]);
  const inner = p.innerDiameterMm / 2;
  const outer = inner + p.thicknessMm;
  const tip = outer + p.earLengthMm;
  const half = p.widthMm / 2;
  requireThat(p.boltHoleDiameterMm < p.earLengthMm, 'the bolt hole is wider than the ear is long');
  requireThat(p.boltHoleDiameterMm < p.widthMm, 'the bolt hole is wider than the clamp');

  const segments = circleSegments(level);
  const ear = Math.asin(p.thicknessMm / outer);
  const body = arc(outer, ear - Math.PI, -ear, arcSteps(Math.PI - 2 * ear, segments));
  const bore = arc(inner, 0, -Math.PI, arcSteps(Math.PI, segments));
  const corner = (x: number, z: number) => new Vector2(x, -z);
  const [rightTip] = sides(corner(tip, p.thicknessMm), corner(tip, 0));
  const [leftTip] = sides(corner(-tip, 0), corner(-tip, p.thicknessMm));
  if (!rightTip || !leftTip) throw new Error('missing side');

  // The flat sides of the ears have holes, so they are built separately below.
  const curved = [rightTip, bore, leftTip, body];
  const contour = [
    rightTip,
    ...sides(lastPoint(rightTip), firstPoint(bore)),
    bore,
    ...sides(lastPoint(bore), firstPoint(leftTip)),
    leftTip,
    ...sides(lastPoint(leftTip), firstPoint(body)),
    body,
    ...sides(lastPoint(body), firstPoint(rightTip)),
  ];
  const earSurfaces = [1, -1].flatMap((side) => {
    const { points, normals = [] } = circle(
      p.boltHoleDiameterMm / 2,
      Math.max(segments / 2, 12),
      new Vector2(side * (outer + p.earLengthMm / 2), 0),
    );
    const hole = { points, normals };
    const rectangle = (start: number) => {
      const [x0, x1] = side > 0 ? [start, tip] : [-tip, -start];
      return [
        new Vector2(x0, -half),
        new Vector2(x1, -half),
        new Vector2(x1, half),
        new Vector2(x0, half),
      ];
    };
    return [
      face(rectangle(inner), [hole], 0, false),
      face(rectangle(lastPoint(body).x), [hole], p.thicknessMm, true),
      band(hole, p.thicknessMm, hole, 0),
    ];
  });
  return {
    geometry: fromMillimetres(
      combine([
        ...ends(contour, -half, half),
        ...walls(curved, -half, half),
        combine(earSurfaces).applyMatrix4(Y_TO_Z),
      ]),
    ),
    attachments: [
      { name: 'contact', position: new Vector3(0, 0, 0), direction: new Vector3(0, 0, -1) },
    ],
  };
};
