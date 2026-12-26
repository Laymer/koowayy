import { circleSegments, axisAttachment, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { combine } from './solids';
import {
  alongX,
  arc,
  attachment,
  CastFlange,
  flangePlate,
  lathe,
  neckOf,
  quarterSteps,
} from './equipment-parts';

/** Flanged body with an open bore along Y and an operating stem towards +X. */
export const ballValveBody: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'boreDiameterMm',
    'lengthMm',
    'bodyDiameterMm',
    'flangeDiameterMm',
    'flangeThicknessMm',
    'boltCircleDiameterMm',
    'boltHoleCount',
    'boltHoleDiameterMm',
    'stemDiameterMm',
    'stemHeightMm',
  ]);
  const flange: CastFlange = {
    name: 'flange',
    outerRadius: p.flangeDiameterMm / 2,
    boreRadius: p.boreDiameterMm / 2,
    thickness: p.flangeThicknessMm,
    boltCircleRadius: p.boltCircleDiameterMm / 2,
    boltHoleCount: p.boltHoleCount,
    boltHoleRadius: p.boltHoleDiameterMm / 2,
  };
  const body = p.bodyDiameterMm / 2;
  const stem = p.stemDiameterMm / 2;
  const neck = neckOf(flange, body);
  const span = p.lengthMm - 2 * flange.thickness;
  requireThat(span > 0, 'the flanges are thicker than the valve is long');
  requireThat(p.stemHeightMm > body, 'the stem ends inside the body');

  // The stem starts in the wall of the body, outside the bore.
  const stemStart = neck.inner + 0.3 * (body - neck.inner);
  const widestGland = Math.min(
    0.3 * span,
    Math.sqrt(Math.max((0.97 * body) ** 2 - stemStart ** 2, 0)),
  );
  requireThat(stem < widestGland, 'the stem is wider than the body can carry');
  const gland = Math.min(1.6 * stem, (stem + widestGland) / 2);
  const glandEnd = body + 0.35 * (p.stemHeightMm - body);
  const chamfer = Math.min(0.15 * stem, 0.2 * (p.stemHeightMm - body));

  const segments = circleSegments(level);
  const steps = quarterSteps(level);
  const middle = p.lengthMm / 2;
  const bulge = [body - neck.outer, 0.3 * span] as const;
  const shell = lathe(
    [
      [neck.inner, flange.thickness / 2],
      [neck.outer, flange.thickness / 2],
      ...arc([neck.outer, middle - 0.08 * span], bulge, -90, 0, steps),
      ...arc([neck.outer, middle + 0.08 * span], bulge, 0, 90, steps),
      [neck.outer, p.lengthMm - flange.thickness / 2],
      [neck.inner, p.lengthMm - flange.thickness / 2],
    ],
    segments,
  );
  const spindle = lathe(
    [
      [0, stemStart],
      [gland, stemStart],
      [gland, glandEnd],
      [stem, glandEnd],
      [stem, p.stemHeightMm - chamfer],
      [stem - chamfer, p.stemHeightMm],
      [0, p.stemHeightMm],
    ],
    segments / 2,
  );
  return {
    geometry: fromMillimetres(
      combine([
        flangePlate(flange, 0, level),
        flangePlate(flange, p.lengthMm - flange.thickness, level),
        shell,
        alongX(spindle, middle),
      ]),
    ),
    attachments: [
      axisAttachment('inlet', 0, false),
      axisAttachment('outlet', p.lengthMm, true),
      attachment('stem', [p.stemHeightMm, middle, 0], [1, 0, 0]),
    ],
  };
};

/**
 * Angle valve with its inlet at the bottom, its outlet towards +X and a spring housing on top. The
 * valve is closed: the inlet bore ends at the disc and the outlet bore at the housing.
 */
export const pressureReliefValve: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'nominalDiameterMm',
    'housingDiameterMm',
    'heightMm',
    'outletHeightMm',
    'outletReachMm',
    'flangeDiameterMm',
    'flangeThicknessMm',
    'flangeBoltCircleDiameterMm',
    'flangeBoltCount',
    'flangeBoltHoleDiameterMm',
  ]);
  const flange: CastFlange = {
    name: 'flange',
    outerRadius: p.flangeDiameterMm / 2,
    boreRadius: p.nominalDiameterMm / 2,
    thickness: p.flangeThicknessMm,
    boltCircleRadius: p.flangeBoltCircleDiameterMm / 2,
    boltHoleCount: p.flangeBoltCount,
    boltHoleRadius: p.flangeBoltHoleDiameterMm / 2,
  };
  const housing = p.housingDiameterMm / 2;
  const neck = neckOf(flange, housing);
  const outletBack = p.outletReachMm - flange.thickness;
  const chamberBottom = p.outletHeightMm - neck.outer;
  const chamberTop = p.outletHeightMm + neck.outer;
  requireThat(outletBack > housing, 'the outlet flange touches the housing');
  requireThat(chamberBottom > flange.thickness, 'the outlet crosses the inlet flange');
  requireThat(p.outletHeightMm >= flange.outerRadius, 'the outlet flange reaches below the inlet');
  requireThat(
    outletBack > flange.outerRadius || p.outletHeightMm - flange.outerRadius > flange.thickness,
    'the flanges collide',
  );
  requireThat(
    p.heightMm >= p.outletHeightMm + flange.outerRadius,
    'the outlet flange is higher than the valve',
  );

  const segments = circleSegments(level);
  const steps = quarterSteps(level);
  // The inlet bore ends below the outlet pipe, which may start above the bore.
  const seat = chamberBottom - 0.05 * (chamberBottom - flange.thickness);
  const rise = p.heightMm - chamberTop;
  const at = (share: number) => chamberTop + share * rise;
  const shoulder = 0.7 * (chamberBottom - flange.thickness);
  const body = lathe(
    [
      [neck.inner, flange.thickness / 2],
      [neck.outer, flange.thickness / 2],
      ...arc([neck.outer, chamberBottom], [housing - neck.outer, shoulder], -90, 0, steps),
      // Joint between the chamber and the spring housing.
      [housing, chamberTop],
      [0.9 * housing, at(0.05)],
      [0.9 * housing, at(0.1)],
      [housing, at(0.1)],
      [housing, at(0.2)],
      [0.78 * housing, at(0.2)],
      ...arc([0.4 * housing, at(0.65)], [0.32 * housing, 0.15 * rise], 0, 90, steps),
      // Cap over the adjusting screw.
      [0.4 * housing, at(0.95)],
      [0.34 * housing, p.heightMm],
      [0, p.heightMm],
      [0, seat],
      [neck.inner, seat],
    ],
    segments,
  );
  const outletStart = 0.9 * Math.sqrt(housing ** 2 - neck.outer ** 2);
  const outletEnd = p.outletReachMm - flange.thickness / 2;
  const outlet = lathe(
    [
      [neck.inner, outletStart],
      [neck.outer, outletStart],
      [neck.outer, outletEnd],
      [neck.inner, outletEnd],
    ],
    segments,
  );
  return {
    geometry: fromMillimetres(
      combine([
        flangePlate(flange, 0, level),
        body,
        alongX(outlet, p.outletHeightMm),
        alongX(flangePlate(flange, outletBack, level, 180), p.outletHeightMm),
      ]),
    ),
    attachments: [
      axisAttachment('inlet', 0, false),
      attachment('outlet', [p.outletReachMm, p.outletHeightMm, 0], [1, 0, 0]),
    ],
  };
};
