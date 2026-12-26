import { BufferGeometry } from 'three';
import { clearanceMm, EQUIPMENT, openDepthMm, Triple } from './equipment-testing';
import { boundsMm, expectClosed, generate, geometryOf, rayHits, volumeMm3 } from './testing';

const LEVELS = [2, 3, 4] as const;

async function build(
  name: keyof typeof EQUIPMENT,
  change: Record<string, number> = {},
  level: (typeof LEVELS)[number] = 4,
): Promise<BufferGeometry> {
  return geometryOf(await generate(name, { ...EQUIPMENT[name].parameters, ...change }, { level }));
}

/** Point on a flange face, measured from hole 0 around the outward direction. */
interface Face {
  readonly center: Triple;
  readonly inward: Triple;
  readonly at: (radius: number, angle: number) => Triple;
}

const facingY = (y: number, up: boolean): Face => ({
  center: [0, y, 0],
  inward: [0, up ? -1 : 1, 0],
  at: (radius, angle) => [radius * Math.cos(angle), y, -radius * Math.sin(angle)],
});

/** Hole 0 of a vertical face lies towards +Y. */
const facingX = (x: number, height: number, inward: 1 | -1): Face => ({
  center: [x, height, 0],
  inward: [inward, 0, 0],
  at: (radius, angle) => [x, height + radius * Math.cos(angle), radius * Math.sin(angle)],
});

const VALVE = { outer: 110, bore: 50, ring: 90, hole: 9, thickness: 20 };

/** Flanges of all equipment, with the name of their hole count and the free depth of their bore. */
const FLANGES = [
  ['ball-valve-body', 'inlet', facingY(0, false), VALVE, 'boltHoleCount', Infinity],
  ['ball-valve-body', 'outlet', facingY(230, true), VALVE, 'boltHoleCount', Infinity],
  ['pressure-relief-valve', 'inlet', facingY(0, false), VALVE, 'flangeBoltCount', 90],
  ['pressure-relief-valve', 'outlet', facingX(180, 160, -1), VALVE, 'flangeBoltCount', 85],
  [
    'pump-casing',
    'suction',
    facingX(-140, 200, 1),
    { outer: 125, bore: 62.5, ring: 105, hole: 9, thickness: 22 },
    'suctionBoltHoleCount',
    150,
  ],
  [
    'pump-casing',
    'discharge',
    facingY(480, true),
    { outer: 110, bore: 50, ring: 90, hole: 9, thickness: 22 },
    'dischargeBoltHoleCount',
    125,
  ],
] as const;

describe.each(FLANGES)('%s %s flange', (name, _, face, size, count, boreDepth) => {
  it.each(LEVELS)('has an open bore at level %d', async (level) => {
    const geometry = await build(name, {}, level);
    const opening = { center: face.center, inward: face.inward, radius: size.bore };
    expect(openDepthMm(geometry, opening)).toBeGreaterThanOrEqual(boreDepth);
  });

  // An odd number distinguishes the direction of hole 0 from its opposite.
  it.each([
    [2, 5],
    [3, 8],
    [4, 5],
    [4, 8],
  ] as const)('has free bolt holes at level %d with %d holes', async (level, holes) => {
    const geometry = await build(name, { [count]: holes }, level);
    const along = (angle: number, radius: number) =>
      openDepthMm(geometry, { center: face.at(size.ring, angle), inward: face.inward, radius });
    for (let i = 0; i < holes; i++) {
      const angle = (i / holes) * 2 * Math.PI;
      // The hole and the seat of the bolt behind it are free.
      expect(along(angle, size.hole)).toBeGreaterThan(size.thickness + 1);
      expect(along(angle + Math.PI / holes, size.hole)).toBeCloseTo(0, 3);
    }
  });

  it('is solid between bore and bolt holes', async () => {
    const geometry = await build(name);
    const { inward, at } = face;
    const [x, y, z] = at(size.bore + 5, 0.4);
    const outside: Triple = [x - inward[0], y - inward[1], z - inward[2]];
    expect(clearanceMm(geometry, outside, inward)).toBeCloseTo(1, 3);
  });
});

describe('cast flanges', () => {
  it.each(LEVELS)('may have bolt holes close to their edge at level %d', async (level) => {
    const geometry = await build('ball-valve-body', { boltCircleDiameterMm: 201 }, level);
    expectClosed(geometry);
    const opening = { center: [100.5, 0, 0], radius: 9, inward: [0, 1, 0] } as const;
    expect(openDepthMm(geometry, opening)).toBeGreaterThan(21);
  });

  it.each(LEVELS)('keep the inlet of a narrow relief valve open at level %d', async (level) => {
    const geometry = await build('pressure-relief-valve', { housingDiameterMm: 125 }, level);
    const opening = { center: [0, 0, 0], radius: 50, inward: [0, 1, 0] } as const;
    expect(openDepthMm(geometry, opening)).toBeGreaterThan(95);
  });
});

describe('handwheel', () => {
  it('has a through bore', async () => {
    const geometry = await build('handwheel');
    const opening = { center: [0, 35, 0], radius: 10, inward: [0, -1, 0] } as const;
    expect(openDepthMm(geometry, opening)).toBe(Infinity);
  });

  it.each(LEVELS)('joins hub and rim with spokes from +X at level %d', async (level) => {
    const geometry = await build('handwheel', {}, level);
    const isMetal = (angle: number, radius: number) =>
      rayHits(geometry, [radius * Math.cos(angle), 100, -radius * Math.sin(angle)], [0, -1, 0]);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * 2 * Math.PI + 0.003;
      for (const radius of [26, 60, 101, 103, 105]) expect(isMetal(angle, radius)).toBe(true);
      expect(isMetal(angle + Math.PI / 5, 60)).toBe(false);
    }
  });

  it('keeps thin rims and their spokes together', async () => {
    const parameters = {
      ...EQUIPMENT.handwheel.parameters,
      outerDiameterMm: 600,
      rimDiameterMm: 8,
    };
    const { min, max } = boundsMm(await generate('handwheel', parameters, { level: 2 }));
    expect(max[0]).toBeCloseTo(300, 3);
    expect(min[2]).toBeCloseTo(-300, 3);
  });
});

describe('electric-motor', () => {
  it('keeps shallow fins at inspection detail', async () => {
    const [few, many] = await Promise.all(
      [12, 36].map((finCount) => build('electric-motor', { finHeightMm: 2, finCount })),
    );
    expect(many?.getAttribute('position').count).toBeGreaterThan(
      few?.getAttribute('position').count ?? Infinity,
    );
  });

  it('has fins separated by grooves down to the core', async () => {
    const geometry = await build('electric-motor');
    const depth = (angle: number) =>
      clearanceMm(
        geometry,
        [200, 140 + 150 * Math.cos(angle), 150 * Math.sin(angle)],
        [0, -Math.cos(angle), -Math.sin(angle)],
      );
    for (let i = -6; i <= 6; i++) {
      const angle = (i / 36) * 2 * Math.PI;
      expect(depth(angle + 0.001)).toBeLessThan(25);
      expect(depth(angle + Math.PI / 36)).toBeGreaterThan(37);
    }
  });

  it('stands on two separate feet below the shaft', async () => {
    const geometry = await build('electric-motor');
    for (const z of [-130, -90, 90, 130]) {
      expect(clearanceMm(geometry, [200, -10, z], [0, 1, 0])).toBeCloseTo(10, 3);
      expect(clearanceMm(geometry, [90, -10, z], [0, 1, 0])).toBeGreaterThan(10.1);
    }
    expect(clearanceMm(geometry, [200, -10, 1], [0, 1, 0])).toBeGreaterThan(19);
    expect(clearanceMm(geometry, [-100, 141, 1], [1, 0, 0])).toBeCloseTo(20, 3);
    expect(clearanceMm(geometry, [-100, 180, 1], [1, 0, 0])).toBeCloseTo(100, 3);
  });
});

describe('round-cover', () => {
  it('is hollow behind its open rim', async () => {
    const opening = { center: [0, 0, 0], radius: 90, inward: [0, 1, 0] } as const;
    expect(openDepthMm(await build('round-cover'), opening)).toBeCloseTo(87, 1);
  });

  it('keeps a sharp inner corner when the wall is thick', async () => {
    const geometry = await build('round-cover', { wallThicknessMm: 60 });
    const opening = { center: [0, 0, 0], radius: 70, inward: [0, 1, 0] } as const;
    expect(openDepthMm(geometry, opening)).toBeCloseTo(30, 3);
  });
});

describe('box-enclosure', () => {
  it('has a lid that overhangs on every side', async () => {
    const geometry = await build('box-enclosure');
    for (const [direction, half] of [
      [[1, 0, 0], 80],
      [[-1, 0, 0], 80],
      [[0, 0, 1], 60],
      [[0, 0, -1], 60],
    ] as const) {
      const gap = (y: number) =>
        clearanceMm(
          geometry,
          [-direction[0] * (half + 10) + 0.5, y, -direction[2] * (half + 10) + 0.5],
          direction,
        );
      expect(gap(40) - gap(85)).toBeCloseTo(3.6, 3);
    }
  });
});

describe('pressure-vessel', () => {
  it('has heads that may meet without a cylinder', async () => {
    const volume = volumeMm3(await build('pressure-vessel', { headDepthMm: 750 }));
    expect(volume / ((4 / 3) * Math.PI * 300 ** 2 * 750)).toBeCloseTo(1, 1);
  });
});

describe('pressure-gauge', () => {
  const FRONT: Triple = [0, 0, -1];
  /** Distance from the plane Z = 100 to the front of the gauge at a clockwise angle from 12 h. */
  const depthAt = (geometry: BufferGeometry, radius: number, clockwiseDegrees: number) => {
    const angle = (clockwiseDegrees * Math.PI) / 180;
    return clearanceMm(
      geometry,
      [radius * Math.sin(angle), 90 + radius * Math.cos(angle), 100],
      FRONT,
    );
  };

  it('points to zero at the lower left', async () => {
    const geometry = await build('pressure-gauge');
    const dial = depthAt(geometry, 25, 0);
    expect(depthAt(geometry, 25, -135.1)).toBeLessThan(dial - 1);
    expect(depthAt(geometry, 25, 135.1)).toBeCloseTo(dial, 3);
    expect(depthAt(geometry, 47, 0)).toBeLessThan(dial - 5);
  });

  it.each([
    [16, 8],
    [10, 10],
    [25, 5],
    [0.6, 6],
  ])('has main marks for a range of %d bar', async (rangeBar, intervals) => {
    const geometry = await build('pressure-gauge', { rangeBar }, 3);
    const dial = depthAt(geometry, 25, 0);
    for (let i = 0; i <= intervals; i++) {
      const angle = -135 + (270 * i) / intervals;
      expect(depthAt(geometry, 36, angle + 0.1)).toBeLessThan(dial - 0.5);
      expect(depthAt(geometry, 36, angle + 135 / intervals)).toBeCloseTo(dial, 3);
    }
  });
});

describe.each(['exchanger-plate', 'exchanger-frame'] as const)('%s', (name) => {
  it.each(LEVELS)('has four open ports at level %d', async (level) => {
    const geometry = await build(name, {}, level);
    for (const y of [125, 975]) {
      for (const z of [-125, 125]) {
        const opening = { center: [0, y, z], radius: 50, inward: [1, 0, 0] } as const;
        expect(openDepthMm(geometry, opening)).toBe(Infinity);
      }
      expect(rayHits(geometry, [-10, y, 3], [1, 0, 0])).toBe(true);
    }
    expect(rayHits(geometry, [-10, 550, 3], [1, 0, 0])).toBe(true);
  });
});

describe('exchanger-plate', () => {
  it('has the same ribs on both sides within its thickness', async () => {
    const geometry = await build('exchanger-plate');
    const depths = Array.from({ length: 200 }, (_, i) => {
      const y = 300 + i * 2.5;
      const front = clearanceMm(geometry, [-10, y, 40], [1, 0, 0]) - 10;
      expect(clearanceMm(geometry, [14, y, 40], [-1, 0, 0]) - 10).toBeCloseTo(front, 3);
      return front;
    });
    expect(Math.min(...depths)).toBeGreaterThan(0.39);
    expect(Math.min(...depths)).toBeLessThan(0.9);
    expect(Math.max(...depths)).toBeCloseTo(1.6, 3);
  });

  it('stays flat when there is no room between the ports', async () => {
    const geometry = await build('exchanger-plate', { portSpacingYMm: 200 });
    expect(clearanceMm(geometry, [-10, 550, 40], [1, 0, 0])).toBeCloseTo(10, 3);
  });
});

describe('exchanger-frame', () => {
  it('has equally spaced through holes near both vertical edges', async () => {
    const geometry = await build('exchanger-frame');
    for (const z of [-214, 214]) {
      for (let i = 0; i < 5; i++) {
        const y = 110 + i * 220;
        const opening = { center: [0, y, z], radius: 13, inward: [1, 0, 0] } as const;
        expect(openDepthMm(geometry, opening)).toBe(Infinity);
        expect(rayHits(geometry, [-10, y + 16, z], [1, 0, 0])).toBe(true);
      }
    }
  });
});

describe('pump-casing', () => {
  it('leaves out the transition when the discharge is as wide as the casing', async () => {
    const parameters = {
      ...EQUIPMENT['pump-casing'].parameters,
      dischargeFlangeDiameterMm: 400,
      dischargeBoltCircleDiameterMm: 360,
      dischargeBoreDiameterMm: 280,
      suctionReachMm: 320,
      dischargeHeightMm: 500,
    };
    const { min, max } = boundsMm(await generate('pump-casing', parameters));
    expect(min[2]).toBeCloseTo(-200, 3);
    expect(max[1]).toBeCloseTo(500, 3);
  });
});

describe('pump-casing', () => {
  it('has room for the installed impeller and its shaft', async () => {
    const casing = await build('pump-casing', { casingDiameterMm: 300, casingWidthMm: 150 });
    // The impeller of the station turns around X at a height of 200 mm, from -30 to 12 mm.
    for (const angle of [0.3, 1.2, 2, 3, 4.1, 5.5]) {
      const [y, z] = [Math.cos(angle), Math.sin(angle)];
      for (const x of [-30, -9, 12]) {
        expect(clearanceMm(casing, [x, 200 + 30 * y, 30 * z], [0, y, z])).toBeGreaterThan(73);
      }
      // A 38 mm shaft passes from the impeller through the drive side.
      expect(rayHits(casing, [12, 200 + 19.5 * y, 19.5 * z], [1, 0, 0])).toBe(false);
    }
  });
});
