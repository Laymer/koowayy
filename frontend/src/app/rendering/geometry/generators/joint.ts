import { Vector2 } from 'three';
import {
  axisAttachment,
  circleSegments,
  fromMillimetres,
  Generator,
  GeneratorGroup,
} from './generator';
import { chamferedHexagon, showsFastenerDetail, threadedShank } from './hardware';
import { readParameters, requireThat } from './parameters';
import { circle, hexagon, prism } from './prism';
import { combine } from './solids';

/** Flange with through holes. The sealing face is at Y = 0 and points to +Y. */
const flange: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'boreDiameterMm',
    'thicknessMm',
    'boltCircleDiameterMm',
    'boltHoleCount',
    'boltHoleDiameterMm',
  ]);
  const ring = p.boltCircleDiameterMm / 2;
  const hole = p.boltHoleDiameterMm / 2;
  requireThat(ring + hole < p.outerDiameterMm / 2, 'bolt holes cross the outer edge');
  requireThat(ring - hole > p.boreDiameterMm / 2, 'bolt holes cross the bore');
  requireThat(
    p.boltHoleCount === 1 || 2 * ring * Math.sin(Math.PI / p.boltHoleCount) > 2 * hole,
    'bolt holes overlap',
  );

  const segments = circleSegments(level);
  const holes = Array.from({ length: p.boltHoleCount }, (_, i) => {
    const center = new Vector2(ring, 0).rotateAround(
      new Vector2(),
      (i / p.boltHoleCount) * 2 * Math.PI,
    );
    return circle(hole, Math.max(segments / 2, 12), center);
  });
  return {
    geometry: fromMillimetres(
      prism(
        circle(p.outerDiameterMm / 2, segments * 2),
        [circle(p.boreDiameterMm / 2, segments), ...holes],
        -p.thicknessMm,
        0,
      ),
    ),
    attachments: [axisAttachment('face', 0, true), axisAttachment('pipe', -p.thicknessMm, false)],
  };
};

/** Flat ring standing on Y = 0. Used for gaskets and washers. */
const flatRing: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['innerDiameterMm', 'outerDiameterMm', 'thicknessMm']);
  requireThat(p.innerDiameterMm < p.outerDiameterMm, 'the opening is larger than the ring');
  const segments = circleSegments(level);
  return {
    geometry: fromMillimetres(
      prism(
        circle(p.outerDiameterMm / 2, segments),
        [circle(p.innerDiameterMm / 2, segments)],
        0,
        p.thicknessMm,
      ),
    ),
    attachments: [axisAttachment('bottom', 0, false), axisAttachment('top', p.thicknessMm, true)],
  };
};

/** Bolt whose head stands on Y = 0. The shank points down. */
const hexBolt: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'threadDiameterMm',
    'lengthMm',
    'threadLengthMm',
    'pitchMm',
    'headAcrossFlatsMm',
    'headHeightMm',
  ]);
  requireThat(p.headAcrossFlatsMm > p.threadDiameterMm, 'the head is narrower than the shank');
  requireThat(p.threadLengthMm <= p.lengthMm, 'the thread is longer than the bolt');
  requireThat(p.pitchMm < p.threadDiameterMm, 'the pitch is larger than the thread');
  const head = showsFastenerDetail(level)
    ? chamferedHexagon(p.headAcrossFlatsMm, p.headHeightMm)
    : prism(hexagon(p.headAcrossFlatsMm), [], 0, p.headHeightMm);
  const shank = threadedShank(
    { diameter: p.threadDiameterMm, pitch: p.pitchMm, threadLength: p.threadLengthMm },
    -p.lengthMm,
    0,
    level,
  );
  return {
    geometry: fromMillimetres(combine([head, shank])),
    attachments: [axisAttachment('bearing', 0, false), axisAttachment('tip', -p.lengthMm, false)],
  };
};

/** Nut standing on Y = 0. */
const hexNut: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'threadDiameterMm',
    'heightMm',
    'acrossFlatsMm',
    'pitchMm',
  ]);
  requireThat(p.acrossFlatsMm > p.threadDiameterMm, 'the nut is narrower than its thread');
  requireThat(p.pitchMm < p.threadDiameterMm, 'the pitch is larger than the thread');
  return {
    geometry: fromMillimetres(
      showsFastenerDetail(level)
        ? chamferedHexagon(p.acrossFlatsMm, p.heightMm, {
            bore: p.threadDiameterMm,
            chamferBottom: true,
          })
        : prism(
            hexagon(p.acrossFlatsMm),
            [circle(p.threadDiameterMm / 2, circleSegments(level) / 2)],
            0,
            p.heightMm,
          ),
    ),
    attachments: [axisAttachment('bearing', 0, false), axisAttachment('top', p.heightMm, true)],
  };
};

export const jointGenerators: GeneratorGroup = {
  'flange@1': flange,
  'gasket@1': flatRing,
  'hex-bolt@1': hexBolt,
  'hex-nut@1': hexNut,
  'washer@1': flatRing,
};
