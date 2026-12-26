import { BufferGeometry } from 'three';
import { circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { circle, prism } from './prism';
import { box, combine, ProfilePoint } from './solids';
import {
  alongX,
  arc,
  attachment,
  CastFlange,
  extrudeX,
  flangePlate,
  lathe,
  neckOf,
  quarterSteps,
} from './equipment-parts';

/** Finned motor on two feet. Its shaft points to −X. */
export const electricMotor: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'frameDiameterMm',
    'lengthMm',
    'finCount',
    'finHeightMm',
    'shaftDiameterMm',
    'shaftLengthMm',
    'axisHeightMm',
    'footLengthMm',
    'footWidthMm',
    'footThicknessMm',
  ]);
  const frame = p.frameDiameterMm / 2;
  const core = frame - p.finHeightMm;
  const shaft = p.shaftDiameterMm / 2;
  const footEdge = p.footWidthMm / 2;
  requireThat(core > 0, 'the fins are higher than the frame radius');
  requireThat(shaft < core, 'the shaft is wider than the frame');
  requireThat(p.axisHeightMm >= frame, 'the frame reaches below the feet');
  requireThat(p.footLengthMm <= p.lengthMm, 'the feet are longer than the motor');
  requireThat(p.footThicknessMm < p.axisHeightMm, 'the feet are thicker than the axis height');

  const segments = circleSegments(level);
  const steps = quarterSteps(level);
  const shield = 0.12 * p.lengthMm;
  const rounding = Math.min(0.08 * p.lengthMm, 0.4 * frame);
  const dish = [0.35 * frame, rounding] as const;
  const front: ProfilePoint[] = [
    [0, 0],
    ...arc([0.65 * frame, rounding], dish, -90, 0, steps),
    [frame, shield],
    [0, shield],
  ];
  const rear = front.map(([r, x]): ProfilePoint => [r, p.lengthMm - x]).reverse();
  const chamfer = Math.min(0.1 * p.shaftDiameterMm, 0.5 * p.shaftLengthMm);

  // The core is a polygon, so its surface is nearer to the axis between two corners.
  const coreSurface = core * Math.cos(Math.PI / segments);
  const finWidth = Math.min(0.35 * p.finHeightMm, (0.8 * Math.PI * core) / p.finCount);
  // The fins end just inside the end shields, which are polygons too.
  const finTop = Math.min(
    frame - 0.02 * p.finHeightMm,
    Math.cos(Math.PI / segments) * Math.sqrt(frame ** 2 - finWidth ** 2 / 4),
  );
  const fins =
    finTop <= core
      ? []
      : Array.from({ length: p.finCount }, (_, i) =>
          box(
            [0.95 * coreSurface, shield / 2, -finWidth / 2],
            [finTop, p.lengthMm - shield / 2, finWidth / 2],
          ).rotateY((i / p.finCount) * 2 * Math.PI),
        );
  const body = combine([
    lathe(front, segments),
    lathe(rear, segments),
    prism(circle(core, segments), [], shield / 2, p.lengthMm - shield / 2),
    lathe(
      [
        [0, -p.shaftLengthMm],
        [shaft - chamfer, -p.shaftLengthMm],
        [shaft, -p.shaftLengthMm + chamfer],
        [shaft, shield / 2],
        [0, shield / 2],
      ],
      segments / 2,
    ),
    ...fins,
  ]);

  // Each foot is a plate with a web that rises into the core.
  const webOuter = Math.min(0.8 * coreSurface, 0.9 * footEdge);
  const webInner = 0.6 * webOuter;
  const webTop = p.axisHeightMm - 0.9 * Math.sqrt(coreSurface ** 2 - webOuter ** 2);
  const footStart = (p.lengthMm - p.footLengthMm) / 2;
  const footEnd = footStart + p.footLengthMm;
  const webInset = 0.05 * p.footLengthMm;
  const feet = [-1, 1].flatMap((side): BufferGeometry[] => {
    const across = (from: number, to: number) => [
      Math.min(side * from, side * to),
      Math.max(side * from, side * to),
    ];
    const [plateStart = 0, plateEnd = 0] = across(0.8 * webInner, footEdge);
    const [webStart = 0, webEnd = 0] = across(webInner, webOuter);
    const plate = box([footStart, 0, plateStart], [footEnd, p.footThicknessMm, plateEnd]);
    if (webTop <= p.footThicknessMm) return [plate];
    return [
      plate,
      box(
        [footStart + webInset, p.footThicknessMm / 2, webStart],
        [footEnd - webInset, webTop, webEnd],
      ),
    ];
  });
  return {
    geometry: fromMillimetres(combine([alongX(body, p.axisHeightMm), ...feet])),
    attachments: [
      attachment('shaft', [-p.shaftLengthMm, p.axisHeightMm, 0], [-1, 0, 0]),
      attachment('base', [p.lengthMm / 2, 0, 0], [0, -1, 0]),
    ],
  };
};

/**
 * Volute casing with its shaft along X. The suction bore ends in the middle of the casing and the
 * discharge bore at its circumference.
 */
export const pumpCasing: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'casingDiameterMm',
    'casingWidthMm',
    'axisHeightMm',
    'suctionBoreDiameterMm',
    'suctionReachMm',
    'suctionFlangeDiameterMm',
    'suctionBoltCircleDiameterMm',
    'suctionBoltHoleCount',
    'suctionBoltHoleDiameterMm',
    'dischargeBoreDiameterMm',
    'dischargeHeightMm',
    'dischargeFlangeDiameterMm',
    'dischargeBoltCircleDiameterMm',
    'dischargeBoltHoleCount',
    'dischargeBoltHoleDiameterMm',
    'flangeThicknessMm',
  ]);
  const suction: CastFlange = {
    name: 'suction',
    outerRadius: p.suctionFlangeDiameterMm / 2,
    boreRadius: p.suctionBoreDiameterMm / 2,
    thickness: p.flangeThicknessMm,
    boltCircleRadius: p.suctionBoltCircleDiameterMm / 2,
    boltHoleCount: p.suctionBoltHoleCount,
    boltHoleRadius: p.suctionBoltHoleDiameterMm / 2,
  };
  const discharge: CastFlange = {
    name: 'discharge',
    outerRadius: p.dischargeFlangeDiameterMm / 2,
    boreRadius: p.dischargeBoreDiameterMm / 2,
    thickness: p.flangeThicknessMm,
    boltCircleRadius: p.dischargeBoltCircleDiameterMm / 2,
    boltHoleCount: p.dischargeBoltHoleCount,
    boltHoleRadius: p.dischargeBoltHoleDiameterMm / 2,
  };
  const casing = p.casingDiameterMm / 2;
  const width = p.casingWidthMm;
  const axis = p.axisHeightMm;
  const inlet = neckOf(suction, casing);
  const outlet = neckOf(discharge, casing);
  const suctionBack = p.suctionReachMm - suction.thickness;
  const dischargeBack = p.dischargeHeightMm - discharge.thickness;
  const dischargeFloor = axis + 1.01 * casing;
  requireThat(suctionBack >= width / 2, 'the suction flange touches the casing');
  requireThat(dischargeBack > dischargeFloor, 'the discharge flange touches the casing');
  requireThat(axis >= Math.max(casing, suction.outerRadius), 'the casing reaches below the base');
  requireThat(
    suctionBack > outlet.outer &&
      (suctionBack > discharge.outerRadius || dischargeBack > axis + suction.outerRadius),
    'the flanges collide',
  );

  const segments = circleSegments(level);
  const steps = quarterSteps(level);
  const eye = inlet.inner + 0.3 * (inlet.outer - inlet.inner);
  const shoulder = inlet.outer + 0.15 * (casing - inlet.outer);
  // The discharge starts outside the impeller chamber. Its rounded root covers the parts of the pipe
  // that are wider than the casing.
  const root = Math.max(
    1.05 * eye,
    Math.min(0.9 * Math.sqrt(casing ** 2 - outlet.outer ** 2), 0.8 * casing),
  );
  // Space for the impeller, open to the suction side, and a bore for its shaft on the drive side.
  const chamber = Math.max(eye, Math.min(0.75 * casing, 0.95 * root));
  const driveBore = Math.min(0.14 * casing, 0.5 * eye);
  const volute = lathe(
    [
      [eye, -width / 2],
      ...arc([shoulder, -0.15 * width], [casing - shoulder, 0.35 * width], -90, 0, steps),
      ...arc([0.55 * casing, 0.05 * width], [0.45 * casing, 0.2 * width], 0, 90, steps),
      [0.4 * casing, 0.25 * width],
      [0.4 * casing, width / 2],
      [driveBore, width / 2],
      [driveBore, 0.1 * width],
      [chamber, 0.1 * width],
      ...(chamber > eye
        ? ([
            [chamber, -0.22 * width],
            [eye, -0.22 * width],
          ] as const)
        : []),
    ],
    segments,
  );
  const suctionPipe = lathe(
    [
      [inlet.inner, -p.suctionReachMm + suction.thickness / 2],
      [inlet.outer, -p.suctionReachMm + suction.thickness / 2],
      [inlet.outer, -0.3 * width],
      [inlet.inner, -0.3 * width],
    ],
    segments,
  );
  const dischargePipe = lathe(
    [
      ...arc([0, axis + casing], [outlet.outer, casing - root], -90, 0, steps),
      [outlet.outer, p.dischargeHeightMm - discharge.thickness / 2],
      [outlet.inner, p.dischargeHeightMm - discharge.thickness / 2],
      [outlet.inner, dischargeFloor],
      [0, dischargeFloor],
    ],
    segments,
  );
  const solids = [
    alongX(combine([volute, suctionPipe]), axis),
    alongX(flangePlate(suction, -p.suctionReachMm, level, 180), axis),
    dischargePipe,
    flangePlate(discharge, dischargeBack, level),
  ];

  // The volute widens tangentially into the discharge on one side. The transition stays outside
  // both bores and is left out where there is no room for it.
  const embedded = 0.95 * casing;
  const wall = (outlet.inner + outlet.outer) / 2;
  const low = (15 * Math.PI) / 180;
  if (wall < embedded * Math.cos(low)) {
    const high = Math.acos(wall / embedded);
    if (high > low && embedded * Math.cos((high - low) / 2) > 1.02 * Math.max(eye, chamber)) {
      const half = Math.min(0.1 * width, 0.7 * outlet.outer);
      solids.push(
        extrudeX(
          [
            [axis + embedded * Math.sin(low), embedded * Math.cos(low)],
            [axis + embedded * Math.sin(high), wall],
            [(dischargeFloor + dischargeBack) / 2, wall],
          ],
          -0.05 * width - half,
          -0.05 * width + half,
        ),
      );
    }
  }
  return {
    geometry: fromMillimetres(combine(solids)),
    attachments: [
      attachment('suction', [-p.suctionReachMm, axis, 0], [-1, 0, 0]),
      attachment('discharge', [0, p.dischargeHeightMm, 0], [0, 1, 0]),
      attachment('shaft', [width / 2, axis, 0], [1, 0, 0]),
    ],
  };
};
