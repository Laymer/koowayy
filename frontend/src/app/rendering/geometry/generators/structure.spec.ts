import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import {
  boundsMm,
  expectClosed,
  expectSoundMesh,
  generate,
  geometryOf,
  grooveVolumeMm3,
  rayHits,
  volumeMm3,
} from './testing';

type Point = [number, number, number];

interface Case {
  readonly generator: string;
  readonly parameters: Record<string, unknown>;
  readonly min: Point;
  readonly max: Point;
  readonly volume: number;
  /** Tolerated relative volume error at level 2, where circles are coarse. Default: exact. */
  readonly coarse?: number;
  /** Name, position in millimetres and direction. */
  readonly attachments: readonly [string, Point, Point][];
}

const BEAM = {
  heightMm: 200,
  widthMm: 100,
  webThicknessMm: 6,
  flangeThicknessMm: 9,
  lengthMm: 1500,
};
const beam = (section: string, area: number): Case => ({
  generator: 'steel-beam',
  parameters: { section, ...BEAM },
  min: [0, -100, -50],
  max: [1500, 100, 50],
  volume: area * 1500,
  attachments: [
    ['start', [0, 0, 0], [-1, 0, 0]],
    ['end', [1500, 0, 0], [1, 0, 0]],
  ],
});

const halfCourse = {
  bottomDiameterMm: 12000,
  topDiameterMm: 10000,
  heightMm: 2000,
  wallThicknessMm: 250,
  sweepDegrees: 180,
};

const CASES = {
  'shell-course half': {
    generator: 'shell-course',
    parameters: halfCourse,
    min: [-6000, 0, -6000],
    max: [6000, 2000, 0],
    volume: (Math.PI * 2000 * 250 * (6000 + 5000 - 250)) / 2,
    coarse: 0.001,
    attachments: [
      ['bottom', [0, 0, 0], [0, -1, 0]],
      ['top', [0, 2000, 0], [0, 1, 0]],
    ],
  },
  'shell-course full': {
    generator: 'shell-course',
    parameters: {
      bottomDiameterMm: 8000,
      topDiameterMm: 9600,
      heightMm: 3000,
      wallThicknessMm: 200,
      sweepDegrees: 360,
    },
    min: [-4800, 0, -4800],
    max: [4800, 3000, 4800],
    volume: Math.PI * 3000 * 200 * (4000 + 4800 - 200),
    coarse: 0.001,
    attachments: [
      ['bottom', [0, 0, 0], [0, -1, 0]],
      ['top', [0, 3000, 0], [0, 1, 0]],
    ],
  },
  'steel-beam I': beam('I', 2 * 100 * 9 + 182 * 6),
  'steel-beam U': beam('U', 2 * 100 * 9 + 182 * 6),
  'steel-beam L': beam('L', 100 * 9 + 191 * 6),
  'steel-beam BOX': beam('BOX', 200 * 100 - 182 * 88),
  'steel-column': {
    generator: 'steel-column',
    parameters: {
      depthMm: 190,
      widthMm: 200,
      webThicknessMm: 6.5,
      flangeThicknessMm: 10,
      heightMm: 3000,
    },
    min: [-95, 0, -100],
    max: [95, 3000, 100],
    volume: (2 * 200 * 10 + 170 * 6.5) * 3000,
    attachments: [
      ['base', [0, 0, 0], [0, -1, 0]],
      ['top', [0, 3000, 0], [0, 1, 0]],
    ],
  },
  baseplate: {
    generator: 'baseplate',
    parameters: {
      lengthMm: 300,
      widthMm: 250,
      thicknessMm: 20,
      holeSpacingXMm: 220,
      holeSpacingZMm: 170,
      holeDiameterMm: 22,
    },
    min: [-150, 0, -125],
    max: [150, 20, 125],
    volume: (300 * 250 - 4 * Math.PI * 11 ** 2) * 20,
    coarse: 0.01,
    attachments: [
      ['bottom', [0, 0, 0], [0, -1, 0]],
      ['top', [0, 20, 0], [0, 1, 0]],
    ],
  },
  'support-bracket': {
    generator: 'support-bracket',
    parameters: {
      depthMm: 200,
      widthMm: 120,
      heightMm: 160,
      thicknessMm: 8,
      holeDiameterMm: 14,
    },
    min: [0, -160, -60],
    max: [200, 0, 60],
    volume: (120 * 160 - 2 * Math.PI * 7 ** 2) * 8 + 192 * 8 * 120 + ((192 * 152) / 2) * 8,
    coarse: 0.01,
    attachments: [
      ['wall', [0, 0, 0], [-1, 0, 0]],
      ['shelf', [100, 0, 0], [0, 1, 0]],
    ],
  },
  'concrete-slab': {
    generator: 'concrete-slab',
    parameters: { lengthMm: 6000, widthMm: 4000, thicknessMm: 200 },
    min: [-3000, 0, -2000],
    max: [3000, 200, 2000],
    volume: 6000 * 4000 * 200,
    attachments: [
      ['bottom', [0, 0, 0], [0, -1, 0]],
      ['top', [0, 200, 0], [0, 1, 0]],
    ],
  },
  'railing-segment': {
    generator: 'railing-segment',
    parameters: { outerDiameterMm: 42.4, lengthMm: 1200 },
    min: [0, -21.2, -21.2],
    max: [1200, 21.2, 21.2],
    volume: Math.PI * 21.2 ** 2 * 1200,
    coarse: 0.12,
    attachments: [
      ['start', [0, 0, 0], [-1, 0, 0]],
      ['end', [1200, 0, 0], [1, 0, 0]],
    ],
  },
  'stair-tread': {
    generator: 'stair-tread',
    parameters: { widthMm: 800, depthMm: 270, thicknessMm: 30, barWidthMm: 5, barCount: 9 },
    min: [0, -30, -400],
    max: [270, 0, 400],
    volume: (2 * 270 * 5 + 9 * 5 * 790) * 30,
    attachments: [['front', [0, 0, 0], [-1, 0, 0]]],
  },
  'socket-screw': {
    generator: 'socket-screw',
    parameters: {
      threadDiameterMm: 16,
      lengthMm: 60,
      threadLengthMm: 44,
      pitchMm: 2,
      headDiameterMm: 24,
      headHeightMm: 16,
      socketAcrossFlatsMm: 14,
      socketDepthMm: 8,
    },
    min: [-12, -60, -12],
    max: [12, 16, 12],
    volume: Math.PI * (12 ** 2 * 16 + 8 ** 2 * 60) - (Math.sqrt(3) / 2) * 14 ** 2 * 8,
    coarse: 0.12,
    attachments: [
      ['bearing', [0, 0, 0], [0, -1, 0]],
      ['tip', [0, -60, 0], [0, -1, 0]],
    ],
  },
  'threaded-rod': {
    generator: 'threaded-rod',
    parameters: { threadDiameterMm: 16, lengthMm: 1000, pitchMm: 2 },
    min: [-8, 0, -8],
    max: [8, 1000, 8],
    volume: Math.PI * 8 ** 2 * 1000,
    coarse: 0.12,
    attachments: [
      ['start', [0, 0, 0], [0, -1, 0]],
      ['end', [0, 1000, 0], [0, 1, 0]],
    ],
  },
} satisfies Record<string, Case>;

const LEVELS = [2, 3, 4] as const;

describe.each(Object.entries<Case>(CASES))('%s generator', (_, expected) => {
  const { generator, parameters } = expected;

  it.each(LEVELS)('has the specified bounding box at level %d', async (level) => {
    const { min, max } = boundsMm(await generate(generator, parameters, { level }));
    [0, 1, 2].forEach((axis) => {
      expect(min[axis]).toBeCloseTo(expected.min[axis] ?? NaN, 3);
      expect(max[axis]).toBeCloseTo(expected.max[axis] ?? NaN, 3);
    });
  });

  it.each(LEVELS)('is a sound, closed mesh at level %d', async (level) => {
    const geometry = geometryOf(await generate(generator, parameters, { level }));
    expectSoundMesh(geometry);
    expectClosed(geometry);
  });

  it.each(LEVELS)('has the expected volume at level %d', async (level) => {
    const measured = volumeMm3(geometryOf(await generate(generator, parameters, { level })));
    const exact = 1e-5;
    const tolerance = expected.coarse
      ? level === 4
        ? Math.min(0.02, expected.coarse)
        : expected.coarse
      : exact;
    const grooves = generator === 'socket-screw' && level === 4 ? grooveVolumeMm3(16, 2, 44) : 0;
    expect(Math.abs(measured / (expected.volume - grooves) - 1)).toBeLessThan(tolerance);
  });

  it('has the specified attachments', async () => {
    const { attachments } = await generate(generator, parameters);
    expect(attachments.map(({ name }) => name)).toEqual(expected.attachments.map(([name]) => name));
    attachments.forEach(({ position, direction }, i) => {
      const [, at, towards] = expected.attachments[i] ?? ['', [], []];
      [0, 1, 2].forEach((axis) => {
        expect(position.getComponent(axis) * 1000).toBeCloseTo(at[axis] ?? NaN, 6);
        expect(direction.getComponent(axis)).toBeCloseTo(towards[axis] ?? NaN, 6);
      });
    });
  });

  it.each([0, -1, NaN, Infinity, '16', undefined])('rejects %s for any parameter', async (bad) => {
    for (const parameter of Object.keys(parameters)) {
      await expect(generate(generator, { ...parameters, [parameter]: bad })).rejects.toThrow(
        parameter,
      );
    }
  });

  it('rejects unknown parameters', async () => {
    await expect(generate(generator, { ...parameters, colour: 1 })).rejects.toThrow('colour');
  });
});

describe('shell-course', () => {
  it('can pick both cut faces and the inner wall through the opening', async () => {
    const course = await generate('shell-course', halfCourse);
    const mesh = new Mesh(geometryOf(course), new MeshBasicMaterial());
    const hit = (x: number) =>
      new Raycaster(new Vector3(x, 1, 1), new Vector3(0, 0, -1)).intersectObject(mesh)[0];
    expect(hit(-5.4)?.point.z).toBeCloseTo(0);
    expect(hit(5.4)?.point.z).toBeCloseTo(0);
    expect(hit(0)?.point.z).toBeCloseTo(-5.25);
    expect(rayHits(mesh.geometry, [0, 1000, 0], [0, 1, 0])).toBe(false);
    expect(rayHits(mesh.geometry, [0, 1000, 0], [0, 0, 1])).toBe(false);
    mesh.material.dispose();
    course.dispose();
  });

  it('rejects closed bores and unsupported sweeps', async () => {
    for (const invalid of [
      { wallThicknessMm: 5000 },
      { bottomDiameterMm: 400 },
      { sweepDegrees: 270 },
    ]) {
      await expect(generate('shell-course', { ...halfCourse, ...invalid })).rejects.toThrow(
        'Invalid geometry',
      );
    }
  });
});

describe('steel-beam', () => {
  // Points of the section as [y, z]: web and flanges are metal, everything else is open.
  it.each([
    [
      'I',
      [
        [0, 0],
        [95, 45],
        [95, -45],
        [-95, 45],
        [-95, -45],
      ],
      [
        [0, 45],
        [0, -45],
        [85, 10],
      ],
    ],
    [
      'U',
      [
        [0, -47],
        [95, 45],
        [-95, 45],
        [95, -45],
        [-95, -45],
      ],
      [
        [0, 0],
        [0, 45],
        [85, 45],
      ],
    ],
    [
      'L',
      [
        [0, -47],
        [95, -47],
        [-95, 45],
        [-95, -45],
      ],
      [
        [0, 0],
        [95, 45],
        [-85, 45],
        [95, 0],
      ],
    ],
    [
      'BOX',
      [
        [0, 47],
        [0, -47],
        [95, 0],
        [-95, 0],
        [95, 45],
      ],
      [
        [0, 0],
        [85, 40],
        [-85, -40],
      ],
    ],
  ] as [string, [number, number][], [number, number][]][])(
    'has metal and openings in the right places for section %s',
    async (section, metal, open) => {
      const geometry = geometryOf(await generate('steel-beam', { section, ...BEAM }));
      const isMetal = ([y, z]: [number, number]) => rayHits(geometry, [1600, y, z], [-1, 0, 0]);
      expect(metal.map(isMetal)).toEqual(metal.map(() => true));
      expect(open.map(isMetal)).toEqual(open.map(() => false));
    },
  );

  it.each(['H', 'i', '', 1, null, ['I']])('rejects section %o', async (section) => {
    await expect(generate('steel-beam', { ...BEAM, section })).rejects.toThrow('section');
  });

  it.each([
    ['I', { webThicknessMm: 100 }, 'web'],
    ['U', { flangeThicknessMm: 100 }, 'flanges'],
    ['L', { flangeThicknessMm: 200 }, 'flanges'],
    ['BOX', { webThicknessMm: 50 }, 'web'],
  ])('rejects impossible dimensions of section %s: %o', async (section, change, message) => {
    await expect(generate('steel-beam', { ...BEAM, section, ...change })).rejects.toThrow(message);
  });

  it('accepts an angle whose legs are thicker than half of the section', async () => {
    const parameters = { ...BEAM, section: 'L', webThicknessMm: 60, flangeThicknessMm: 120 };
    const geometry = geometryOf(await generate('steel-beam', parameters));
    expectClosed(geometry);
    expect(volumeMm3(geometry) / ((100 * 120 + 80 * 60) * 1500)).toBeCloseTo(1, 5);
  });
});

describe('steel-column', () => {
  it('has flanges facing ±X, joined by a web along X', async () => {
    const geometry = geometryOf(await generate('steel-column', CASES['steel-column'].parameters));
    const isMetal = (x: number, z: number) => rayHits(geometry, [x, 3100, z], [0, -1, 0]);
    expect([isMetal(90, 95), isMetal(-90, -95), isMetal(0, 0)]).toEqual([true, true, true]);
    expect([isMetal(0, 95), isMetal(0, -95), isMetal(80, 10)]).toEqual([false, false, false]);
  });
});

describe('baseplate', () => {
  it('has four open holes in otherwise solid metal', async () => {
    const geometry = geometryOf(await generate('baseplate', CASES.baseplate.parameters));
    const isMetal = (x: number, z: number) => rayHits(geometry, [x, 100, z], [0, -1, 0]);
    for (const x of [-110, 110]) {
      for (const z of [-85, 85]) {
        expect(isMetal(x, z)).toBe(false);
        expect(isMetal(x + 10, z)).toBe(false);
        expect(isMetal(x + 12, z)).toBe(true);
      }
    }
    expect([isMetal(0, 0), isMetal(110, 0), isMetal(0, 85)]).toEqual([true, true, true]);
  });
});

describe('support-bracket', () => {
  it('has two open holes through the back plate', async () => {
    const { parameters } = CASES['support-bracket'];
    const geometry = geometryOf(await generate('support-bracket', parameters));
    const isMetal = (y: number, z: number) => rayHits(geometry, [-50, y, z], [1, 0, 0]);
    expect([isMetal(-80, 30), isMetal(-80, -30)]).toEqual([false, false]);
    expect([isMetal(-80, 0), isMetal(-80, 50), isMetal(-40, 30)]).toEqual([true, true, true]);
  });

  it('has one central gusset below the shelf', async () => {
    const { parameters } = CASES['support-bracket'];
    const geometry = geometryOf(await generate('support-bracket', parameters));
    const isMetal = (x: number, y: number) => rayHits(geometry, [x, y, 100], [0, 0, -1]);
    expect(isMetal(50, -50)).toBe(true);
    expect(isMetal(150, -120)).toBe(false);
    // Between the shelf and the back plate, beside the gusset.
    expect(rayHits(geometry, [50, -50, 5], [0, 0, 1])).toBe(false);
    expect(rayHits(geometry, [50, -50, 5], [0, 0, -1])).toBe(true);
  });
});

describe('stair-tread', () => {
  it('has equal bars from the front to the rear edge with openings between them', async () => {
    const geometry = geometryOf(await generate('stair-tread', CASES['stair-tread'].parameters));
    const isMetal = (x: number, z: number) => rayHits(geometry, [x, 100, z], [0, -1, 0]);
    const pitch = (270 - 5) / 8;
    for (let i = 0; i < 9; i++) {
      expect(isMetal(i * pitch + 2.4, 0.5)).toBe(true);
      if (i < 8) expect(isMetal((i + 0.5) * pitch + 2.5, 0.5)).toBe(false);
    }
    const opening = 0.5 * pitch + 2.5;
    expect([isMetal(opening, 398), isMetal(opening, -398)]).toEqual([true, true]);
    expect([isMetal(opening, 394), isMetal(opening, -394)]).toEqual([false, false]);
  });
});

describe('socket-screw', () => {
  it('has a hexagonal recess of the given depth with corners on the X axis', async () => {
    const geometry = geometryOf(await generate('socket-screw', CASES['socket-screw'].parameters));
    // Inside the recess, the way up is free, and sideways there is a wall.
    expect(rayHits(geometry, [0.3, 8.1, 0.2], [0, 1, 0])).toBe(false);
    expect(rayHits(geometry, [0.3, 8.1, 0.2], [0, -1, 0])).toBe(true);
    expect(rayHits(geometry, [0.3, 8.1, 0.2], [1, 0, 0])).toBe(true);
    // Below its floor there is metal: from inside a solid, all faces are back faces.
    expect(rayHits(geometry, [0.3, 7.9, 0.2], [1, 0, 0])).toBe(false);
    // The corner radius is 8.08 mm and the flats are 7 mm from the axis.
    expect(rayHits(geometry, [7.9, 12, 0.01], [1, 0, 0])).toBe(true);
    expect(rayHits(geometry, [0.01, 12, 6.9], [0, 0, 1])).toBe(true);
    expect(rayHits(geometry, [0.01, 12, 7.1], [0, 0, 1])).toBe(false);
  });

  it.each(LEVELS)('keeps a socket almost as wide as the head closed at level %d', async (level) => {
    const parameters = { ...CASES['socket-screw'].parameters, socketAcrossFlatsMm: 20.7 };
    const geometry = geometryOf(await generate('socket-screw', parameters, { level }));
    expectSoundMesh(geometry);
    expectClosed(geometry);
  });
});

it.each<[keyof typeof CASES, Record<string, number>, string]>([
  ['steel-column', { webThicknessMm: 200 }, 'web'],
  ['steel-column', { flangeThicknessMm: 95 }, 'flanges'],
  ['baseplate', { holeSpacingXMm: 278 }, 'outer edge'],
  ['baseplate', { holeSpacingZMm: 228 }, 'outer edge'],
  ['baseplate', { holeSpacingXMm: 22 }, 'overlap'],
  ['baseplate', { holeSpacingZMm: 20 }, 'overlap'],
  ['support-bracket', { depthMm: 8 }, 'back plate'],
  ['support-bracket', { heightMm: 8 }, 'shelf'],
  ['support-bracket', { holeDiameterMm: 60 }, 'outer edge'],
  ['support-bracket', { holeDiameterMm: 53 }, 'gusset'],
  ['support-bracket', { heightMm: 28 }, 'cross the shelf'],
  ['stair-tread', { barCount: 1 }, 'barCount'],
  ['stair-tread', { barCount: 2.5 }, 'barCount'],
  ['stair-tread', { barCount: 54 }, 'openings'],
  ['stair-tread', { widthMm: 10 }, 'side plates'],
  ['socket-screw', { headDiameterMm: 16 }, 'narrower'],
  ['socket-screw', { threadLengthMm: 61 }, 'thread'],
  ['socket-screw', { pitchMm: 16 }, 'pitch'],
  ['socket-screw', { socketDepthMm: 16 }, 'deeper'],
  ['socket-screw', { socketAcrossFlatsMm: 21 }, 'wider'],
  ['threaded-rod', { pitchMm: 16 }, 'pitch'],
])('%s rejects impossible dimensions %o', async (name, change, message) => {
  const { generator, parameters } = CASES[name];
  await expect(generate(generator, { ...parameters, ...change })).rejects.toThrow(message);
});
