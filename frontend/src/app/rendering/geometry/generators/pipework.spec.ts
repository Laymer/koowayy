import {
  boundsMm,
  expectClosed,
  expectSoundMesh,
  generate,
  geometryOf,
  rayHits,
  volumeMm3,
} from './testing';

type Triple = [number, number, number];

interface Case {
  readonly version?: number;
  readonly parameters: Record<string, number>;
  readonly min: Triple;
  readonly max: Triple;
  readonly volume: number;
  /** Name, position in millimetres and direction. */
  readonly attachments: readonly [string, Triple, Triple][];
}

const LEVELS = [2, 3, 4] as const;
const UP: Triple = [0, 1, 0];
const DOWN: Triple = [0, -1, 0];

const OUTER = 57.15;
const INNER = OUTER - 3.6;
const PIPE = { outerDiameterMm: 114.3, wallThicknessMm: 3.6 };
const RING = Math.PI * (OUTER ** 2 - INNER ** 2);

const FLANGE = {
  outerDiameterMm: 220,
  thicknessMm: 20,
  boltCircleDiameterMm: 180,
  boltHoleCount: 8,
  boltHoleDiameterMm: 18,
};
const WELD_NECK = {
  ...FLANGE,
  boreDiameterMm: 107.1,
  raisedFaceDiameterMm: 158,
  raisedFaceHeightMm: 3,
  neckDiameterMm: 114.3,
  hubDiameterMm: 130,
  hubLengthMm: 32,
};
const TEE = {
  mainOuterDiameterMm: 114.3,
  branchOuterDiameterMm: 114.3,
  wallThicknessMm: 3.6,
  lengthMm: 210,
  branchLengthMm: 105,
};
const SUPPORT = {
  pipeDiameterMm: 114.3,
  axisHeightMm: 200,
  widthMm: 150,
  lengthMm: 200,
  plateThicknessMm: 8,
};
const CLAMP = {
  innerDiameterMm: 114.3,
  widthMm: 40,
  thicknessMm: 6,
  earLengthMm: 35,
  boltHoleDiameterMm: 13,
};

function frustum(r0: number, r1: number, height: number): number {
  return (Math.PI * height * (r0 ** 2 + r0 * r1 + r1 ** 2)) / 3;
}

/** Volume of two solid cylinders that cross like a tee, integrated over the width of the branch. */
function crossedCylinders(main: number, branch: number, length: number, reach: number): number {
  const steps = 20000;
  let volume = Math.PI * main ** 2 * length;
  for (let i = 0; i < steps; i++) {
    const z = ((i + 0.5) / steps) * branch;
    const beyondMain = reach - Math.sqrt(main ** 2 - z ** 2);
    volume += (4 * Math.sqrt(branch ** 2 - z ** 2) * beyondMain * branch) / steps;
  }
  return volume;
}

function teeVolume(main: number, branch: number, wall: number): number {
  return (
    crossedCylinders(main, branch, TEE.lengthMm, TEE.branchLengthMm) -
    crossedCylinders(main - wall, branch - wall, TEE.lengthMm, TEE.branchLengthMm)
  );
}

function elbow(angleDegrees: number, max: Triple): Case {
  const bend = 152.4;
  const angle = (angleDegrees * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return {
    parameters: { ...PIPE, bendRadiusMm: bend, angleDegrees },
    min: [-OUTER, 0, -OUTER],
    max,
    volume: RING * bend * angle,
    attachments: [
      ['start', [0, 0, 0], DOWN],
      ['end', [bend * (1 - cos), bend * sin, 0], [sin, cos, 0]],
    ],
  };
}

function tee(branchOuterDiameterMm: number): Case {
  return {
    parameters: { ...TEE, branchOuterDiameterMm },
    min: [-OUTER, -105, -OUTER],
    max: [105, 105, OUTER],
    volume: teeVolume(OUTER, branchOuterDiameterMm / 2, 3.6),
    attachments: [
      ['start', [0, -105, 0], DOWN],
      ['end', [0, 105, 0], UP],
      ['branch', [105, 0, 0], [1, 0, 0]],
    ],
  };
}

function reducer(inletOuterDiameterMm: number, outletOuterDiameterMm: number): Case {
  const [r0, r1] = [inletOuterDiameterMm / 2, outletOuterDiameterMm / 2];
  const widest = Math.max(r0, r1);
  return {
    parameters: {
      inletOuterDiameterMm,
      outletOuterDiameterMm,
      wallThicknessMm: 3.6,
      lengthMm: 100,
    },
    min: [-widest, 0, -widest],
    max: [widest, 100, widest],
    volume: frustum(r0, r1, 100) - frustum(r0 - 3.6, r1 - 3.6, 100),
    attachments: [
      ['inlet', [0, 0, 0], DOWN],
      ['outlet', [0, 100, 0], UP],
    ],
  };
}

const HOLE_AREA = Math.PI * 9 ** 2;
const SADDLE = OUTER + SUPPORT.plateThicknessMm;
/** Area of the clamp ears that lies outside the ring: a strip minus the part inside the circle. */
const CLAMP_OUTER = OUTER + CLAMP.thicknessMm;
const EAR_START = Math.sqrt(CLAMP_OUTER ** 2 - CLAMP.thicknessMm ** 2);
const EAR_AREA =
  CLAMP.thicknessMm * (CLAMP_OUTER + CLAMP.earLengthMm) -
  (EAR_START * CLAMP.thicknessMm + CLAMP_OUTER ** 2 * Math.asin(CLAMP.thicknessMm / CLAMP_OUTER)) /
    2;

const CASES: Record<string, Case> = {
  'straight-pipe': {
    parameters: { ...PIPE, lengthMm: 500 },
    min: [-OUTER, 0, -OUTER],
    max: [OUTER, 500, OUTER],
    volume: RING * 500,
    attachments: [
      ['start', [0, 0, 0], DOWN],
      ['end', [0, 500, 0], UP],
    ],
  },
  'pipe-elbow (90°)': elbow(90, [152.4, 152.4 + OUTER, OUTER]),
  'pipe-elbow (45°)': elbow(45, [
    152.4 - (152.4 - OUTER) * Math.SQRT1_2,
    (152.4 + OUTER) * Math.SQRT1_2,
    OUTER,
  ]),
  'pipe-elbow (135°)': elbow(135, [152.4 + (152.4 + OUTER) * Math.SQRT1_2, 152.4 + OUTER, OUTER]),
  'pipe-elbow (180°)': elbow(180, [2 * 152.4 + OUTER, 152.4 + OUTER, OUTER]),
  'pipe-tee (equal)': tee(114.3),
  'pipe-tee (almost equal)': tee(114.2),
  'pipe-tee (reduced)': tee(60.3),
  'pipe-tee (small branch)': tee(21.3),
  'pipe-reducer (narrowing)': reducer(114.3, 88.9),
  'pipe-reducer (widening)': reducer(60.3, 114.3),
  'flange (weld neck)': {
    version: 2,
    parameters: WELD_NECK,
    min: [-110, -52, -110],
    max: [110, 0, 110],
    volume:
      Math.PI * 79 ** 2 * 3 +
      (Math.PI * 110 ** 2 - 8 * HOLE_AREA) * 17 +
      frustum(65, OUTER, 32) -
      Math.PI * INNER ** 2 * 52,
    attachments: [
      ['face', [0, 0, 0], UP],
      ['pipe', [0, -52, 0], DOWN],
    ],
  },
  'blind-flange': {
    parameters: FLANGE,
    min: [-110, -20, -110],
    max: [110, 0, 110],
    volume: (Math.PI * 110 ** 2 - 8 * HOLE_AREA) * 20,
    attachments: [['face', [0, 0, 0], UP]],
  },
  'pipe-support': {
    parameters: SUPPORT,
    min: [-100, 0, -75],
    // The cradle holds 120° of the pipe and so ends half a radius below its axis.
    max: [100, 200 - OUTER / 2, 75],
    volume: (150 * 8 + (200 - SADDLE - 8) * 8 + (Math.PI / 3) * (SADDLE ** 2 - OUTER ** 2)) * 200,
    attachments: [
      ['base', [0, 0, 0], DOWN],
      ['saddle', [0, 200 - OUTER, 0], UP],
    ],
  },
  'pipe-clamp': {
    parameters: CLAMP,
    min: [-CLAMP_OUTER - 35, -20, 0],
    max: [CLAMP_OUTER + 35, 20, CLAMP_OUTER],
    volume:
      ((Math.PI / 2) * (CLAMP_OUTER ** 2 - OUTER ** 2) + 2 * EAR_AREA) * 40 -
      2 * Math.PI * 6.5 ** 2 * 6,
    attachments: [['contact', [0, 0, 0], [0, 0, -1]]],
  },
};

function create(name: string, { version = 1, parameters }: Case, level: 2 | 3 | 4 = 4) {
  return generate(name.split(' ')[0] ?? name, parameters, { level, version });
}

describe.each(Object.entries(CASES))('%s', (name, expected) => {
  it.each(LEVELS)('has the size and position of the convention at level %d', async (level) => {
    const { min, max } = boundsMm(await create(name, expected, level));
    for (const axis of [0, 1, 2] as const) {
      expect(min[axis]).toBeCloseTo(expected.min[axis], 3);
      expect(max[axis]).toBeCloseTo(expected.max[axis], 3);
    }
  });

  it.each(LEVELS)('is one sound, closed solid at level %d', async (level) => {
    const geometry = geometryOf(await create(name, expected, level));
    expectSoundMesh(geometry);
    expectClosed(geometry);
    const deviation = Math.abs(volumeMm3(geometry) / expected.volume - 1);
    expect(deviation).toBeLessThan(level === 4 ? 0.02 : 0.12);
  });

  it('has fewer triangles at lower levels', async () => {
    const [low = 0, middle = 0, high = 0] = await Promise.all(
      LEVELS.map(
        async (level) =>
          (geometryOf(await create(name, expected, level)).getIndex()?.count ?? 0) / 3,
      ),
    );
    expect(low).toBeLessThan(middle);
    expect(middle).toBeLessThan(high);
    expect(high).toBeLessThan(3500);
  });

  it('has the attachments of the convention', async () => {
    const { attachments } = await create(name, expected);
    expect(attachments.map((attachment) => attachment.name)).toEqual(
      expected.attachments.map(([attachment]) => attachment),
    );
    expected.attachments.forEach(([, position, direction], i) => {
      const actual = attachments[i];
      for (const axis of [0, 1, 2] as const) {
        expect(actual?.position.toArray()[axis]).toBeCloseTo(position[axis] / 1000, 6);
        expect(actual?.direction.toArray()[axis]).toBeCloseTo(direction[axis], 6);
      }
    });
  });

  it.each([0, -1, NaN, Infinity, '16', undefined])('rejects %s for any parameter', async (bad) => {
    const { version, parameters } = expected;
    for (const parameter of Object.keys(parameters)) {
      await expect(
        generate(name.split(' ')[0] ?? name, { ...parameters, [parameter]: bad }, { version }),
      ).rejects.toThrow(parameter);
    }
  });

  it('rejects unknown parameters', async () => {
    const parameters = { ...expected.parameters, colour: 1 };
    await expect(create(name, { ...expected, parameters })).rejects.toThrow('colour');
  });
});

/** Points spread over a circular opening, off the edges of the facets. */
function across(radius: number): [number, number][] {
  return [0, 0.5, 0.95].flatMap((share) =>
    Array.from({ length: 7 }, (_, i): [number, number] => {
      const angle = 0.1 + (i / 7) * 2 * Math.PI;
      return [share * radius * Math.cos(angle), share * radius * Math.sin(angle)];
    }),
  );
}

describe('open bores', () => {
  it.each([
    ['straight-pipe', INNER],
    ['pipe-reducer (narrowing)', 44.45 - 3.6],
    ['flange (weld neck)', INNER],
  ])('%s is open from end to end', async (name, radius) => {
    const expected = CASES[name];
    if (!expected) throw new Error('missing case');
    const geometry = geometryOf(await create(name, expected));
    for (const [x, z] of across(radius)) {
      expect(rayHits(geometry, [x, 1000, z], DOWN)).toBe(false);
      expect(rayHits(geometry, [x, -1000, z], UP)).toBe(false);
    }
    expect(rayHits(geometry, [radius + 1.5, 1000, 0.1], DOWN)).toBe(true);
  });

  it('pipe-elbow is open at both ends', async () => {
    const geometry = geometryOf(await create('pipe-elbow', elbow(90, [0, 0, 0])));
    for (const [u, z] of across(INNER - 1)) {
      expect(rayHits(geometry, [u, 3, z], DOWN)).toBe(false);
      expect(rayHits(geometry, [149.4, 152.4 + u, z], [1, 0, 0])).toBe(false);
    }
    expect(rayHits(geometry, [OUTER - 1.8, -10, 0.1], UP)).toBe(true);
  });

  it.each([114.3, 60.3, 21.3])('pipe-tee with a %d mm branch has no inner walls', async (size) => {
    const branch = size / 2 - 3.6;
    for (const level of LEVELS) {
      const geometry = geometryOf(await create('pipe-tee', tee(size), level));
      // At level 2 the facets of the bore lie up to 2 % inside the circle.
      for (const [u, z] of across(INNER * 0.98)) {
        expect(rayHits(geometry, [u, 1000, z], DOWN)).toBe(false);
        expect(rayHits(geometry, [u, -1000, z], UP)).toBe(false);
      }
      for (const [y, z] of across(branch * 0.98)) {
        // From the main axis out of the branch, and against the wall opposite the branch.
        expect(rayHits(geometry, [0, y, z], [1, 0, 0])).toBe(false);
        expect(rayHits(geometry, [0, y, z], [-1, 0, 0])).toBe(true);
      }
      expect(rayHits(geometry, [1000, 0.1, branch + 1.8], [-1, 0, 0])).toBe(true);
    }
  });
});

describe('holes', () => {
  it.each(['flange (weld neck)', 'blind-flange'])(
    '%s has holes at multiples of 45° from +X and metal between them',
    async (name) => {
      const expected = CASES[name];
      if (!expected) throw new Error('missing case');
      const geometry = geometryOf(await create(name, expected));
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8;
        const [x, z] = [90 * Math.cos(angle), -90 * Math.sin(angle)];
        expect(rayHits(geometry, [x, 100, z], DOWN)).toBe(i % 2 === 1);
        expect(rayHits(geometry, [x, -100, z], UP)).toBe(i % 2 === 1);
      }
    },
  );

  it.each([1, 2, 3, 4, 5, 6, 8, 12, 16, 20, 24])(
    'gives sound faces with %d bolt holes',
    async (boltHoleCount) => {
      const change = { boltHoleCount, boltHoleDiameterMm: 14 };
      for (const level of LEVELS) {
        for (const resolved of [
          await generate('blind-flange', { ...FLANGE, ...change }, { level }),
          await generate('flange', { ...WELD_NECK, ...change }, { level, version: 2 }),
        ]) {
          expectSoundMesh(geometryOf(resolved));
          expectClosed(geometryOf(resolved));
        }
      }
    },
  );

  it('blind-flange has no bore', async () => {
    const geometry = geometryOf(await generate('blind-flange', FLANGE));
    expect(rayHits(geometry, [1, 100, 2], DOWN)).toBe(true);
  });

  it('starts odd bolt patterns on +X', async () => {
    const parameters = { ...FLANGE, boltHoleCount: 3 };
    const geometry = geometryOf(await generate('blind-flange', parameters));
    expect(rayHits(geometry, [90, 100, 0], DOWN)).toBe(false);
    expect(rayHits(geometry, [-90, 100, 0.1], DOWN)).toBe(true);
    const z = -90 * Math.sin((2 * Math.PI) / 3);
    expect(rayHits(geometry, [-45, 100, z], DOWN)).toBe(false);
  });

  it('pipe-clamp has a hole along Z in the middle of each ear', async () => {
    const geometry = geometryOf(await generate('pipe-clamp', CLAMP));
    const middle = CLAMP_OUTER + 17.5;
    for (const side of [1, -1]) {
      for (const [dx, y] of across(6)) {
        expect(rayHits(geometry, [side * middle + dx, y, 100], [0, 0, -1])).toBe(false);
        expect(rayHits(geometry, [side * middle + dx, y, -100], [0, 0, 1])).toBe(false);
      }
      expect(rayHits(geometry, [side * (middle + 8), 0.1, 100], [0, 0, -1])).toBe(true);
      expect(rayHits(geometry, [side * (middle - 8), 0.1, -100], [0, 0, 1])).toBe(true);
    }
    // The body is only on the +Z side and leaves room for the pipe.
    expect(rayHits(geometry, [10, 0.1, 0], [0, 0, 1])).toBe(true);
    expect(rayHits(geometry, [10, 0.1, 0], [0, 0, -1])).toBe(false);
    expect(rayHits(geometry, [10, 100, 40], DOWN)).toBe(false);
  });

  it('pipe-support leaves the pipe free and carries it from below', async () => {
    const geometry = geometryOf(await generate('pipe-support', SUPPORT));
    for (const [y, z] of across(INNER)) {
      expect(rayHits(geometry, [-1000, 200 + y, z], [1, 0, 0])).toBe(false);
    }
    expect(rayHits(geometry, [1, 200, 2], DOWN)).toBe(true);
    // Web below the cradle, and nothing beside it.
    expect(rayHits(geometry, [-1000, 70, 1], [1, 0, 0])).toBe(true);
    expect(rayHits(geometry, [-1000, 70, 10], [1, 0, 0])).toBe(false);
  });
});

describe('impossible dimensions', () => {
  const ELBOW = { ...PIPE, bendRadiusMm: 152.4, angleDegrees: 90 };
  const REDUCER = {
    inletOuterDiameterMm: 114.3,
    outletOuterDiameterMm: 88.9,
    wallThicknessMm: 3.6,
    lengthMm: 100,
  };

  it.each<[string, number, Record<string, number>, Record<string, number>, string]>([
    ['straight-pipe', 1, { ...PIPE, lengthMm: 500 }, { wallThicknessMm: 57.15 }, 'no bore'],
    ['pipe-elbow', 1, ELBOW, { wallThicknessMm: 60 }, 'no bore'],
    ['pipe-elbow', 1, ELBOW, { angleDegrees: 181 }, '180°'],
    ['pipe-elbow', 1, ELBOW, { bendRadiusMm: 50 }, 'bend radius'],
    ['pipe-tee', 1, TEE, { branchOuterDiameterMm: 120 }, 'wider than the main pipe'],
    ['pipe-tee', 1, TEE, { branchOuterDiameterMm: 7 }, 'no bore'],
    ['pipe-tee', 1, TEE, { lengthMm: 110 }, 'shorter'],
    ['pipe-tee', 1, TEE, { branchLengthMm: 57 }, 'inside the main pipe'],
    ['pipe-reducer', 1, REDUCER, { wallThicknessMm: 45 }, 'no bore'],
    ['flange', 2, WELD_NECK, { boltHoleDiameterMm: 50 }, 'outer edge'],
    ['flange', 2, WELD_NECK, { boltHoleCount: 40 }, 'overlap'],
    ['flange', 2, WELD_NECK, { boltHoleCount: 7.5 }, 'boltHoleCount'],
    ['flange', 2, WELD_NECK, { boreDiameterMm: 115 }, 'wider than the neck'],
    ['flange', 2, WELD_NECK, { neckDiameterMm: 131 }, 'wider than the hub'],
    ['flange', 2, WELD_NECK, { hubDiameterMm: 162 }, 'cross the hub'],
    ['flange', 2, WELD_NECK, { raisedFaceDiameterMm: 162 }, 'cross the raised face'],
    ['flange', 2, WELD_NECK, { raisedFaceDiameterMm: 100 }, 'wider than the raised face'],
    ['flange', 2, WELD_NECK, { raisedFaceHeightMm: 20 }, 'thicker than the flange'],
    ['blind-flange', 1, FLANGE, { boltCircleDiameterMm: 210 }, 'outer edge'],
    ['blind-flange', 1, FLANGE, { boltCircleDiameterMm: 40 }, 'overlap'],
    ['pipe-support', 1, SUPPORT, { axisHeightMm: 70 }, 'no room for a web'],
    ['pipe-support', 1, SUPPORT, { widthMm: 100 }, 'wider than the base plate'],
    ['pipe-clamp', 1, CLAMP, { boltHoleDiameterMm: 35 }, 'the ear is long'],
    ['pipe-clamp', 1, CLAMP, { widthMm: 12 }, 'wider than the clamp'],
  ])('%s %d %o rejects %o', async (name, version, parameters, change, message) => {
    await expect(generate(name, { ...parameters, ...change }, { version })).rejects.toThrow(
      message,
    );
  });
});
