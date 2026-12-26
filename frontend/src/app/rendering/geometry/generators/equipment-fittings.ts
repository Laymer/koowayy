import { BufferGeometry, Vector2 } from 'three';
import { DetailLevel } from '../geometry-provider';
import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { circle, hexagon, prism } from './prism';
import { combine, Y_TO_X, Y_TO_Z } from './solids';
import { arc, lathe, smallCircleSegments } from './equipment-parts';

/** Handwheel around Y. Spoke 0 points to +X. */
export const handwheel: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'rimDiameterMm',
    'hubDiameterMm',
    'hubHeightMm',
    'boreDiameterMm',
    'spokeCount',
  ]);
  const rim = p.rimDiameterMm / 2;
  const hub = p.hubDiameterMm / 2;
  const bore = p.boreDiameterMm / 2;
  const rimCenter = p.outerDiameterMm / 2 - rim;
  requireThat(bore < hub, 'the bore is wider than the hub');
  requireThat(hub < rimCenter - rim, 'the hub touches the rim');

  // Spokes start in the wall of the hub, outside the bore.
  const spokeStart = (bore + hub) / 2;
  const spoke = Math.min(
    0.7 * rim,
    0.35 * p.hubHeightMm,
    0.9 * Math.sqrt(hub ** 2 - spokeStart ** 2),
  );
  requireThat(
    p.spokeCount === 1 || hub * Math.sin(Math.PI / p.spokeCount) > spoke,
    'the spokes overlap',
  );

  const segments = circleSegments(level);
  const middle = p.hubHeightMm / 2;
  const ring = lathe(
    arc([rimCenter, middle], [rim, rim], 0, 360, smallCircleSegments(level)).slice(1),
    segments,
    50,
  );
  const spokes = Array.from({ length: p.spokeCount }, (_, i) => {
    const angle = (i / p.spokeCount) * 2 * Math.PI;
    // The rim is a polygon, so its centre line is nearer to the axis between two corners.
    const step = (2 * Math.PI) / segments;
    const rimAtSpoke = (rimCenter * Math.cos(step / 2)) / Math.cos((angle % step) - step / 2);
    return prism(circle(spoke, smallCircleSegments(level)), [], spokeStart, rimAtSpoke)
      .applyMatrix4(Y_TO_X)
      .rotateY(angle)
      .translate(0, middle, 0);
  });
  return {
    geometry: fromMillimetres(
      combine([
        ring,
        prism(circle(hub, segments), [circle(bore, segments)], 0, p.hubHeightMm),
        ...spokes,
      ]),
    ),
    attachments: [axisAttachment('stem', 0, false)],
  };
};

/** Clockwise sweep of the scale. Zero is at the lower left, as on common gauges. */
const SCALE_START_DEGREES = 225;
const SCALE_SWEEP_DEGREES = 270;

/** Distance between main scale marks: 1, 2 or 5 times a power of ten, for 4 to 10 intervals. */
function scaleStep(range: number): number {
  const power = 10 ** Math.floor(Math.log10(range / 10) + 1e-9);
  return power * ([1, 2, 5, 10].find((step) => range / (power * step) <= 10 + 1e-6) ?? 10);
}

/** Scale marks as raised bars on the dial, seen from the front with X right and Y up. */
function scaleMarks(
  range: number,
  radius: number,
  [bottom, top]: readonly [number, number],
  level: DetailLevel,
): BufferGeometry[] {
  const divisions = level >= 4 ? 5 : 1;
  const step = scaleStep(range) / divisions;
  return Array.from({ length: Math.floor(range / step + 1e-6) + 1 }, (_, i) => {
    const main = i % divisions === 0;
    const angle =
      ((SCALE_START_DEGREES - (SCALE_SWEEP_DEGREES * i * step) / range) * Math.PI) / 180;
    const inner = (main ? 0.66 : 0.72) * radius;
    const half = (main ? 0.012 : 0.006) * radius;
    const points = [
      new Vector2(inner, -half),
      new Vector2(0.78 * radius, -half),
      new Vector2(0.78 * radius, half),
      new Vector2(inner, half),
    ].map((point) => point.rotateAround(new Vector2(), angle));
    return prism({ points }, [], bottom, top);
  });
}

/** Dial gauge on a vertical stem. The dial faces +Z and its pointer rests at zero. */
export const pressureGauge: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'dialDiameterMm',
    'depthMm',
    'rangeBar',
    'stemDiameterMm',
    'stemLengthMm',
  ]);
  const radius = p.dialDiameterMm / 2;
  const stem = p.stemDiameterMm / 2;
  const front = p.depthMm / 2;
  requireThat(p.stemDiameterMm < p.depthMm, 'the stem is wider than the case is deep');
  requireThat(p.stemDiameterMm < 0.4 * p.dialDiameterMm, 'the stem is too wide for the dial');

  const segments = circleSegments(level);
  const edge = Math.min(0.06 * radius, 0.1 * p.depthMm);
  const recess = Math.min(0.2 * p.depthMm, 0.15 * radius);
  const dial = front - recess;
  const raised = (share: number) => [dial - 0.1 * recess, dial + share * recess] as const;
  const housing = lathe(
    [
      [0, -front],
      [radius - edge, -front],
      [radius, -front + edge],
      [radius, front - edge],
      [radius - edge, front],
      [0.86 * radius, front],
      [0.86 * radius, dial],
      [0, dial],
    ],
    segments,
  );
  const zero = (SCALE_START_DEGREES * Math.PI) / 180;
  const pointer = [
    new Vector2(-0.2 * radius, -0.03 * radius),
    new Vector2(0.62 * radius, -0.006 * radius),
    new Vector2(0.62 * radius, 0.006 * radius),
    new Vector2(-0.2 * radius, 0.03 * radius),
  ].map((point) => point.rotateAround(new Vector2(), zero));
  const face = combine([
    housing,
    ...scaleMarks(p.rangeBar, radius, raised(0.15), level),
    prism({ points: pointer }, [], ...raised(0.4)),
    prism(circle(0.08 * radius, smallCircleSegments(level)), [], ...raised(0.6)),
  ])
    .applyMatrix4(Y_TO_Z)
    .translate(0, p.stemLengthMm + radius, 0);

  // The stem ends in the solid lower edge of the case, below the recessed dial.
  const stemEnd = p.stemLengthMm + radius - Math.sqrt(radius ** 2 - stem ** 2) + 0.03 * radius;
  const wrenchFlats = (p.stemDiameterMm + Math.min(1.4 * p.stemDiameterMm, p.depthMm)) / 2;
  return {
    geometry: fromMillimetres(
      combine([
        face,
        prism(circle(stem, segments / 2), [], 0, stemEnd),
        prism(hexagon(wrenchFlats), [], 0.5 * p.stemLengthMm, 0.85 * p.stemLengthMm),
      ]),
    ),
    attachments: [axisAttachment('process', 0, false)],
  };
};
