import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { prism } from './prism';
import { combine, ProfilePoint } from './solids';
import { arc, lathe, quarterSteps, roundedRectangle } from './equipment-parts';

/** Cup with an open rim at Y = 0 and a rounded closed end. */
export const roundCover: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['outerDiameterMm', 'depthMm', 'wallThicknessMm']);
  const radius = p.outerDiameterMm / 2;
  const wall = p.wallThicknessMm;
  requireThat(wall < radius, 'the wall is thicker than the radius');
  requireThat(wall < p.depthMm, 'the wall is thicker than the depth');

  const steps = quarterSteps(level);
  const corner = Math.min(0.3 * radius, 0.6 * p.depthMm);
  const center: ProfilePoint = [radius - corner, p.depthMm - corner];
  const inside: ProfilePoint[] =
    corner > wall
      ? arc(center, [corner - wall, corner - wall], 90, 0, steps)
      : [[radius - wall, p.depthMm - wall]];
  const profile: ProfilePoint[] = [
    [radius, 0],
    ...arc(center, [corner, corner], 0, 90, steps),
    [0, p.depthMm],
    [0, p.depthMm - wall],
    ...inside,
    [radius - wall, 0],
  ];
  return {
    geometry: fromMillimetres(lathe(profile, circleSegments(level))),
    attachments: [axisAttachment('rim', 0, false)],
  };
};

/** Closed box whose lid overhangs the body slightly. */
export const boxEnclosure: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['lengthMm', 'widthMm', 'heightMm', 'lidThicknessMm']);
  requireThat(p.lidThicknessMm < p.heightMm, 'the lid is thicker than the box is high');

  const shortest = Math.min(p.lengthMm, p.widthMm);
  const overhang = Math.min(0.5 * p.lidThicknessMm, 0.03 * shortest);
  const corner = 0.06 * shortest;
  const steps = quarterSteps(level);
  const underLid = p.heightMm - p.lidThicknessMm;
  const body = roundedRectangle(
    p.lengthMm - 2 * overhang,
    p.widthMm - 2 * overhang,
    corner - overhang,
    steps,
  );
  return {
    geometry: fromMillimetres(
      combine([
        prism(body, [], 0, underLid + 0.5 * p.lidThicknessMm),
        prism(roundedRectangle(p.lengthMm, p.widthMm, corner, steps), [], underLid, p.heightMm),
      ]),
    ),
    attachments: [axisAttachment('bottom', 0, false)],
  };
};

/** Upright cylinder between two ellipsoidal heads. */
export const pressureVessel: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['outerDiameterMm', 'lengthMm', 'headDepthMm']);
  requireThat(2 * p.headDepthMm <= p.lengthMm, 'the heads are deeper than the vessel is long');
  const head = [p.outerDiameterMm / 2, p.headDepthMm] as const;
  const steps = quarterSteps(level) + 2;
  return {
    geometry: fromMillimetres(
      lathe(
        [
          ...arc([0, p.headDepthMm], head, -90, 0, steps),
          ...arc([0, p.lengthMm - p.headDepthMm], head, 0, 90, steps),
        ],
        circleSegments(level),
      ),
    ),
    attachments: [axisAttachment('bottom', 0, false), axisAttachment('top', p.lengthMm, true)],
  };
};
