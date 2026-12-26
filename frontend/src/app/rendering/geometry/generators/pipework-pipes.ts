import { BufferGeometry, Matrix4, Vector3 } from 'three';
import { axisAttachment, circleSegments, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { combine, revolve } from './solids';
import { ruled, Vertex } from './pipework-surfaces';

const QUARTER = Math.PI / 2;

/** Open tube standing on Y = 0. */
export const straightPipe: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['outerDiameterMm', 'wallThicknessMm', 'lengthMm']);
  const outer = p.outerDiameterMm / 2;
  const inner = outer - p.wallThicknessMm;
  requireThat(inner > 0, 'the wall leaves no bore');
  return {
    geometry: fromMillimetres(
      revolve(
        [
          [inner, 0],
          [outer, 0],
          [outer, p.lengthMm],
          [inner, p.lengthMm],
        ],
        circleSegments(level),
      ),
    ),
    attachments: [axisAttachment('start', 0, false), axisAttachment('end', p.lengthMm, true)],
  };
};

/** Concentric cone with a constant wall thickness, measured at right angles to the axis. */
export const pipeReducer: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'inletOuterDiameterMm',
    'outletOuterDiameterMm',
    'wallThicknessMm',
    'lengthMm',
  ]);
  const inlet = p.inletOuterDiameterMm / 2;
  const outlet = p.outletOuterDiameterMm / 2;
  requireThat(p.wallThicknessMm < Math.min(inlet, outlet), 'the wall leaves no bore');
  return {
    geometry: fromMillimetres(
      revolve(
        [
          [inlet - p.wallThicknessMm, 0],
          [inlet, 0],
          [outlet, p.lengthMm],
          [outlet - p.wallThicknessMm, p.lengthMm],
        ],
        circleSegments(level),
      ),
    ),
    attachments: [axisAttachment('inlet', 0, false), axisAttachment('outlet', p.lengthMm, true)],
  };
};

/** Bent tube that starts along +Y and turns towards +X. */
export const pipeElbow: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'outerDiameterMm',
    'wallThicknessMm',
    'bendRadiusMm',
    'angleDegrees',
  ]);
  const outer = p.outerDiameterMm / 2;
  const inner = outer - p.wallThicknessMm;
  const bend = p.bendRadiusMm;
  const angle = (p.angleDegrees * Math.PI) / 180;
  requireThat(inner > 0, 'the wall leaves no bore');
  requireThat(p.angleDegrees <= 180, 'the elbow bends by more than 180°');
  requireThat(bend > outer, 'the bend radius is smaller than the pipe radius');

  const segments = circleSegments(level);
  const turn = (by: number) =>
    new Matrix4()
      .makeTranslation(bend, 0, 0)
      .multiply(new Matrix4().makeRotationZ(-by))
      .multiply(new Matrix4().makeTranslation(-bend, 0, 0));
  /** Circle across the pipe. The normal is given by its radial and axial parts. */
  const ring = (radius: number, by: number, radial: number, axial: number): Vertex[] =>
    Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * 2 * Math.PI;
      const direction = new Vector3(Math.cos(a), 0, -Math.sin(a));
      return {
        position: direction.clone().multiplyScalar(radius).applyMatrix4(turn(by)),
        normal: direction.multiplyScalar(radial).setY(axial).transformDirection(turn(by)),
      };
    });

  // An elbow beyond 90° is highest at 90°, so that station exists at every detail level.
  const stations = [0];
  for (const [from, to] of [
    [0, Math.min(angle, QUARTER)],
    [QUARTER, angle],
  ] as const) {
    const steps = Math.ceil(((to - from) / QUARTER) * (segments / 6) - 1e-9);
    for (let i = 1; i <= steps; i++) stations.push(from + ((to - from) * i) / steps);
  }

  return {
    geometry: fromMillimetres(
      combine([
        ruled(stations.map((by) => ring(outer, by, 1, 0))),
        ruled([...stations].reverse().map((by) => ring(inner, by, -1, 0))),
        ruled([ring(inner, 0, 0, -1), ring(outer, 0, 0, -1)]),
        ruled([ring(outer, angle, 0, 1), ring(inner, angle, 0, 1)]),
      ]),
    ),
    attachments: [
      axisAttachment('start', 0, false),
      {
        name: 'end',
        position: new Vector3(
          bend * (1 - Math.cos(angle)),
          bend * Math.sin(angle),
          0,
        ).multiplyScalar(0.001),
        direction: new Vector3(Math.sin(angle), Math.cos(angle), 0),
      },
    ],
  };
};

/** Columns around the main pipe of a tee, and the exact curve where the branch meets it. */
interface TeeSkin {
  /** Angle about +Y, and the height above Y = 0 at which the main pipe starts. */
  readonly columns: readonly { readonly angle: number; readonly height: number }[];
  /** Points of the intersection curve with the normal of the branch. */
  readonly curve: readonly Vertex[];
}

/**
 * Two perpendicular cylinders cut along their intersection. `gapSteps` is the number of columns
 * between the edge of the branch and ±Z. All columns run along the cylinder, so the facets of the
 * main pipe stay straight right up to the curve.
 */
function teeSkin(main: number, branch: number, segments: number, gapSteps: number): TeeSkin {
  const meet = (i: number) => {
    const phi = (i / segments) * 2 * Math.PI;
    return { phi, angle: Math.asin((branch / main) * Math.sin(phi)) };
  };
  const quarter = segments / 4;
  const columns: { angle: number; height: number }[] = [];
  for (let i = -quarter; i <= quarter; i++) {
    const { phi, angle } = meet(i);
    columns.push({ angle, height: Math.abs(i) === quarter ? 0 : branch * Math.cos(phi) });
  }
  const edge = meet(quarter).angle;
  const addColumns = (from: number, to: number, steps: number) => {
    for (let i = 1; i <= steps; i++) {
      columns.push({ angle: from + ((to - from) * i) / steps, height: 0 });
    }
  };
  addColumns(edge, QUARTER, gapSteps);
  addColumns(QUARTER, 3 * QUARTER, segments / 2);
  addColumns(3 * QUARTER, 4 * QUARTER - edge, gapSteps);
  columns.pop(); // The last column is the first one again.

  const curve = Array.from({ length: segments }, (_, i): Vertex => {
    const { phi, angle } = meet(i);
    const normal = new Vector3(0, Math.cos(phi), -Math.sin(phi));
    return {
      position: normal
        .clone()
        .multiplyScalar(branch)
        .setX(main * Math.cos(angle)),
      normal,
    };
  });
  return { columns, curve };
}

/** Main pipe along Y with a branch along +X. The bores meet without a wall between them. */
export const pipeTee: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'mainOuterDiameterMm',
    'branchOuterDiameterMm',
    'wallThicknessMm',
    'lengthMm',
    'branchLengthMm',
  ]);
  const main = p.mainOuterDiameterMm / 2;
  const branch = p.branchOuterDiameterMm / 2;
  const wall = p.wallThicknessMm;
  const end = p.lengthMm / 2;
  requireThat(branch <= main, 'the branch is wider than the main pipe');
  requireThat(wall < branch, 'the wall leaves no bore');
  requireThat(end > branch, 'the main pipe is shorter than the branch is wide');
  requireThat(p.branchLengthMm > main, 'the branch ends inside the main pipe');

  const segments = circleSegments(level);
  const gap = QUARTER - Math.asin(branch / main);
  const gapSteps = Math.ceil((gap / QUARTER) * (segments / 4));
  const skins = [
    { radius: main, ...teeSkin(main, branch, segments, gapSteps) },
    { radius: main - wall, ...teeSkin(main - wall, branch - wall, segments, gapSteps) },
  ] as const;
  const [outside, inside] = skins;

  type Skin = (typeof skins)[number];
  /** Row around the main pipe. `y` is a height, or the side on which to follow the curve. */
  const mainRow = (skin: Skin, y: number | 'above' | 'below', radial: number, axial: number) =>
    skin.columns.map(({ angle, height }): Vertex => {
      const direction = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
      return {
        position: direction
          .clone()
          .multiplyScalar(skin.radius)
          .setY(y === 'above' ? height : y === 'below' ? -height : y),
        normal: direction.multiplyScalar(radial).setY(axial),
      };
    });
  const branchRow = (skin: Skin, atEnd: boolean, radial: number, axial: number) =>
    skin.curve.map(({ position, normal }): Vertex => ({
      position: atEnd ? position.clone().setX(p.branchLengthMm) : position,
      normal: normal.clone().multiplyScalar(radial).setX(axial),
    }));

  const surfaces: BufferGeometry[] = [];
  for (const skin of skins) {
    const sign = skin === outside ? 1 : -1;
    for (const rows of [
      [mainRow(skin, -end, sign, 0), mainRow(skin, 'below', sign, 0)],
      [mainRow(skin, 'above', sign, 0), mainRow(skin, end, sign, 0)],
      [branchRow(skin, true, sign, 0), branchRow(skin, false, sign, 0)],
    ]) {
      surfaces.push(ruled(sign > 0 ? rows : rows.reverse()));
    }
  }
  surfaces.push(
    ruled([mainRow(inside, -end, 0, -1), mainRow(outside, -end, 0, -1)]),
    ruled([mainRow(outside, end, 0, 1), mainRow(inside, end, 0, 1)]),
    ruled([branchRow(inside, true, 0, 1), branchRow(outside, true, 0, 1)]),
  );
  return {
    geometry: fromMillimetres(combine(surfaces)),
    attachments: [
      axisAttachment('start', -end, false),
      axisAttachment('end', end, true),
      {
        name: 'branch',
        position: new Vector3(p.branchLengthMm * 0.001, 0, 0),
        direction: new Vector3(1, 0, 0),
      },
    ],
  };
};
