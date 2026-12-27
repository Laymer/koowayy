import { BufferGeometry, Vector2, Vector3 } from 'three';
import { AttachmentPoint } from '../geometry-provider';
import {
  axisAttachment,
  circleSegments,
  fromMillimetres,
  Generator,
  GeneratorGroup,
} from './generator';
import { threadedShank } from './hardware';
import { readParameters, requireThat } from './parameters';
import { circle, hexagon, Outline, prism } from './prism';
import { box, combine, revolve, Y_TO_X, Y_TO_Z } from './solids';

/** Attachment in millimetres, with a unit direction. */
function attachment(
  name: string,
  positionMm: readonly [number, number, number],
  direction: readonly [number, number, number],
): AttachmentPoint {
  return {
    name,
    position: new Vector3(...positionMm).multiplyScalar(0.001),
    direction: new Vector3(...direction),
  };
}

/** Attachments of a part that runs along X from 0 to its length. */
function endsAlongX(lengthMm: number): AttachmentPoint[] {
  return [
    attachment('start', [0, 0, 0], [-1, 0, 0]),
    attachment('end', [lengthMm, 0, 0], [1, 0, 0]),
  ];
}

function rectangle(halfX: number, halfY: number): Vector2[] {
  return [
    new Vector2(halfX, -halfY),
    new Vector2(halfX, halfY),
    new Vector2(-halfX, halfY),
    new Vector2(-halfX, -halfY),
  ];
}

/**
 * Solid along X. Outline x is measured along +Y and outline y along +Z. The half turn of the outline
 * compensates for `Y_TO_X`, which turns +X to −Y, and for outlines being drawn towards −Z.
 */
function prismAlongX(
  outline: Outline,
  holes: readonly Outline[],
  start: number,
  end: number,
): BufferGeometry {
  const halfTurn = ({ points, normals }: Outline): Outline => ({
    points: points.map((point) => point.clone().negate()),
    ...(normals && { normals: normals.map((normal) => normal.clone().negate()) }),
  });
  return prism(halfTurn(outline), holes.map(halfTurn), start, end).applyMatrix4(Y_TO_X);
}

const SECTIONS = ['I', 'U', 'L', 'BOX'] as const;
type Section = (typeof SECTIONS)[number];

interface SectionSize {
  readonly height: number;
  readonly width: number;
  readonly web: number;
  readonly flange: number;
}

/** Steel section with its height along outline x and its width along outline y. */
function steelSection(
  section: Section,
  { height, width, web, flange }: SectionSize,
): { outline: Outline; holes: Outline[] } {
  const webs = section === 'BOX' ? 2 : 1;
  const flanges = section === 'L' ? 1 : 2;
  requireThat(webs * web < width, 'the web is thicker than the section is wide');
  requireThat(flanges * flange < height, 'the flanges are thicker than the section is high');

  const h = height / 2;
  const w = width / 2;
  const inner = h - flange;
  const polygon = (points: readonly (readonly [number, number])[]): Outline => ({
    points: points.map(([x, y]) => new Vector2(x, y)),
  });
  switch (section) {
    case 'I':
      return {
        outline: polygon([
          [h, -w],
          [h, w],
          [inner, w],
          [inner, web / 2],
          [-inner, web / 2],
          [-inner, w],
          [-h, w],
          [-h, -w],
          [-inner, -w],
          [-inner, -web / 2],
          [inner, -web / 2],
          [inner, -w],
        ]),
        holes: [],
      };
    case 'U':
      return {
        outline: polygon([
          [h, -w],
          [h, w],
          [inner, w],
          [inner, web - w],
          [-inner, web - w],
          [-inner, w],
          [-h, w],
          [-h, -w],
        ]),
        holes: [],
      };
    case 'L':
      return {
        outline: polygon([
          [h, -w],
          [h, web - w],
          [-inner, web - w],
          [-inner, w],
          [-h, w],
          [-h, -w],
        ]),
        holes: [],
      };
    case 'BOX':
      return {
        outline: { points: rectangle(h, w) },
        holes: [{ points: rectangle(inner, w - web) }],
      };
  }
}

/** Beam along X, with its section centred on the X axis. */
const steelBeam: Generator = ({ section: name, ...parameters }) => {
  const section = SECTIONS.find((candidate) => candidate === name);
  if (!section) throw new Error(`Invalid geometry parameter section: ${String(name)}`);
  const p = readParameters(parameters, [
    'heightMm',
    'widthMm',
    'webThicknessMm',
    'flangeThicknessMm',
    'lengthMm',
  ]);
  const { outline, holes } = steelSection(section, {
    height: p.heightMm,
    width: p.widthMm,
    web: p.webThicknessMm,
    flange: p.flangeThicknessMm,
  });
  return {
    geometry: fromMillimetres(prismAlongX(outline, holes, 0, p.lengthMm)),
    attachments: endsAlongX(p.lengthMm),
  };
};

/** I-section standing on Y = 0, with its depth along X. */
const steelColumn: Generator = (parameters) => {
  const p = readParameters(parameters, [
    'depthMm',
    'widthMm',
    'webThicknessMm',
    'flangeThicknessMm',
    'heightMm',
  ]);
  const { outline, holes } = steelSection('I', {
    height: p.depthMm,
    width: p.widthMm,
    web: p.webThicknessMm,
    flange: p.flangeThicknessMm,
  });
  return {
    geometry: fromMillimetres(prism(outline, holes, 0, p.heightMm)),
    attachments: [axisAttachment('base', 0, false), axisAttachment('top', p.heightMm, true)],
  };
};

/** Plate on Y = 0 with four through holes. */
const baseplate: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'lengthMm',
    'widthMm',
    'thicknessMm',
    'holeSpacingXMm',
    'holeSpacingZMm',
    'holeDiameterMm',
  ]);
  requireThat(
    p.holeSpacingXMm + p.holeDiameterMm < p.lengthMm &&
      p.holeSpacingZMm + p.holeDiameterMm < p.widthMm,
    'holes cross the outer edge',
  );
  requireThat(Math.min(p.holeSpacingXMm, p.holeSpacingZMm) > p.holeDiameterMm, 'the holes overlap');
  const holes = rectangle(p.holeSpacingXMm / 2, p.holeSpacingZMm / 2).map((center) =>
    circle(p.holeDiameterMm / 2, circleSegments(level) / 2, center),
  );
  return {
    geometry: fromMillimetres(
      prism({ points: rectangle(p.lengthMm / 2, p.widthMm / 2) }, holes, 0, p.thicknessMm),
    ),
    attachments: [axisAttachment('bottom', 0, false), axisAttachment('top', p.thicknessMm, true)],
  };
};

/** Bracket on the wall plane X = 0, with the upper face of its shelf at Y = 0. */
const supportBracket: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'depthMm',
    'widthMm',
    'heightMm',
    'thicknessMm',
    'holeDiameterMm',
  ]);
  const { depthMm: depth, widthMm: width, heightMm: height, thicknessMm: thickness } = p;
  const hole = p.holeDiameterMm / 2;
  requireThat(thickness < depth, 'the back plate is thicker than the bracket is deep');
  requireThat(thickness < height, 'the shelf is thicker than the bracket is high');
  requireThat(width / 4 + hole < width / 2, 'holes cross the outer edge');
  requireThat(width / 4 - hole > thickness / 2, 'holes cross the gusset');
  requireThat(height / 2 - hole > thickness, 'holes cross the shelf');

  const middle = -height / 2;
  const backPlate = prismAlongX(
    { points: rectangle(height / 2, width / 2).map((point) => point.setX(point.x + middle)) },
    [-width / 4, width / 4].map((z) =>
      circle(hole, circleSegments(level) / 2, new Vector2(middle, z)),
    ),
    0,
    thickness,
  );
  const shelf = box([thickness, -thickness, -width / 2], [depth, 0, width / 2]);
  // Y_TO_Z leaves the outline in the XY plane and extrudes it along Z.
  const gusset = prism(
    {
      points: [
        new Vector2(thickness, -height),
        new Vector2(depth, -thickness),
        new Vector2(thickness, -thickness),
      ],
    },
    [],
    -thickness / 2,
    thickness / 2,
  ).applyMatrix4(Y_TO_Z);
  return {
    geometry: fromMillimetres(combine([backPlate, shelf, gusset])),
    attachments: [
      attachment('wall', [0, 0, 0], [-1, 0, 0]),
      attachment('shelf', [depth / 2, 0, 0], [0, 1, 0]),
    ],
  };
};

/** Slab standing on Y = 0. */
const concreteSlab: Generator = (parameters) => {
  const p = readParameters(parameters, ['lengthMm', 'widthMm', 'thicknessMm']);
  return {
    geometry: fromMillimetres(
      box([-p.lengthMm / 2, 0, -p.widthMm / 2], [p.lengthMm / 2, p.thicknessMm, p.widthMm / 2]),
    ),
    attachments: [axisAttachment('bottom', 0, false), axisAttachment('top', p.thicknessMm, true)],
  };
};

/** Solid round bar along X. */
const railingSegment: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['outerDiameterMm', 'lengthMm']);
  return {
    geometry: fromMillimetres(
      prismAlongX(circle(p.outerDiameterMm / 2, circleSegments(level)), [], 0, p.lengthMm),
    ),
    attachments: endsAlongX(p.lengthMm),
  };
};

/** Grating with its walking surface at Y = 0 and its front edge at X = 0. */
const stairTread: Generator = (parameters) => {
  const p = readParameters(parameters, [
    'widthMm',
    'depthMm',
    'thicknessMm',
    'barWidthMm',
    'barCount',
  ]);
  const { barCount: count, barWidthMm: bar, depthMm: depth, thicknessMm: thickness } = p;
  requireThat(count >= 2, 'barCount must include a front and a rear bar');
  requireThat(count * bar < depth, 'the bars leave no openings');
  requireThat(2 * bar < p.widthMm, 'the side plates are wider than the tread');

  const side = p.widthMm / 2;
  const plates = [-side, side - bar].map((z) => box([0, -thickness, z], [depth, 0, z + bar]));
  const bars = Array.from({ length: count }, (_, i) => {
    const x = (i / (count - 1)) * (depth - bar);
    return box([x, -thickness, bar - side], [x + bar, 0, side - bar]);
  });
  return {
    geometry: fromMillimetres(combine([...plates, ...bars])),
    attachments: [attachment('front', [0, 0, 0], [-1, 0, 0])],
  };
};

/** Screw whose round head stands on Y = 0. The shank points down. */
const socketScrew: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'threadDiameterMm',
    'lengthMm',
    'threadLengthMm',
    'pitchMm',
    'headDiameterMm',
    'headHeightMm',
    'socketAcrossFlatsMm',
    'socketDepthMm',
  ]);
  const socket = hexagon(p.socketAcrossFlatsMm);
  requireThat(p.headDiameterMm > p.threadDiameterMm, 'the head is narrower than the shank');
  requireThat(p.threadLengthMm <= p.lengthMm, 'the thread is longer than the screw');
  requireThat(p.pitchMm < p.threadDiameterMm, 'the pitch is larger than the thread');
  requireThat(p.socketDepthMm < p.headHeightMm, 'the socket is deeper than the head');
  requireThat(
    (2 * p.socketAcrossFlatsMm) / Math.sqrt(3) < p.headDiameterMm,
    'the socket is wider than the head',
  );

  // With a multiple of 12, the head has a vertex outside each socket corner at every detail level.
  const head = circle(p.headDiameterMm / 2, Math.ceil(circleSegments(level) / 12) * 12);
  const socketFloor = p.headHeightMm - p.socketDepthMm;
  return {
    geometry: fromMillimetres(
      combine([
        prism(head, [socket], socketFloor, p.headHeightMm),
        prism(head, [], 0, socketFloor),
        threadedShank(
          { diameter: p.threadDiameterMm, pitch: p.pitchMm, threadLength: p.threadLengthMm },
          -p.lengthMm,
          0,
          level,
        ),
      ]),
    ),
    attachments: [axisAttachment('bearing', 0, false), axisAttachment('tip', -p.lengthMm, false)],
  };
};

/** Rod standing on Y = 0. */
const threadedRod: Generator = (parameters, level) => {
  const p = readParameters(parameters, ['threadDiameterMm', 'lengthMm', 'pitchMm']);
  requireThat(p.pitchMm < p.threadDiameterMm, 'the pitch is larger than the thread');
  return {
    geometry: fromMillimetres(
      threadedShank(
        { diameter: p.threadDiameterMm, pitch: p.pitchMm, threadLength: p.lengthMm },
        0,
        p.lengthMm,
        level,
      ),
    ),
    attachments: [axisAttachment('start', 0, false), axisAttachment('end', p.lengthMm, true)],
  };
};

/** Hollow, tapered course. Match the tessellation of adjacent rims even across detail levels. */
const shellCourse: Generator = (parameters) => {
  const p = readParameters(parameters, [
    'bottomDiameterMm',
    'topDiameterMm',
    'heightMm',
    'wallThicknessMm',
    'sweepDegrees',
  ]);
  const bottom = p.bottomDiameterMm / 2;
  const top = p.topDiameterMm / 2;
  const { sweepDegrees, heightMm, wallThicknessMm } = p;
  requireThat(wallThicknessMm < Math.min(bottom, top), 'the wall closes the shell');
  requireThat(sweepDegrees === 180 || sweepDegrees === 360, 'expected a half or full turn');
  return {
    geometry: fromMillimetres(
      revolve(
        [
          [bottom - wallThicknessMm, 0],
          [bottom, 0],
          [top, heightMm],
          [top - wallThicknessMm, heightMm],
        ],
        sweepDegrees === 180 ? 48 : 96,
        sweepDegrees,
      ),
    ),
    attachments: [axisAttachment('bottom', 0, false), axisAttachment('top', heightMm, true)],
  };
};

export const structureGenerators: GeneratorGroup = {
  'baseplate@1': baseplate,
  'concrete-slab@1': concreteSlab,
  'railing-segment@1': railingSegment,
  'shell-course@1': shellCourse,
  'socket-screw@1': socketScrew,
  'stair-tread@1': stairTread,
  'steel-beam@1': steelBeam,
  'steel-column@1': steelColumn,
  'support-bracket@1': supportBracket,
  'threaded-rod@1': threadedRod,
};
