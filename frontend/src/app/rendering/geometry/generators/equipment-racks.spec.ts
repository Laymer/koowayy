import { BufferGeometry } from 'three';
import { clearanceMm, EQUIPMENT, openDepthMm } from './equipment-testing';
import { expectClosed, expectSoundMesh, generate, geometryOf } from './testing';

const LEVELS = [2, 3, 4] as const;
const UNIT = 44.45;

async function build(
  name: 'rack-frame' | 'server-chassis' | 'cable-tray',
  change: Record<string, number> = {},
  level: (typeof LEVELS)[number] = 4,
): Promise<BufferGeometry> {
  return geometryOf(await generate(name, { ...EQUIPMENT[name].parameters, ...change }, { level }));
}

describe('rack-frame', () => {
  const firstUnit = (2200 - 42 * UNIT) / 2;

  it.each(LEVELS)('is open from front to rear at every unit at level %d', async (level) => {
    const geometry = await build('rack-frame', {}, level);
    for (let unit = 0; unit < 42; unit++) {
      // A 440 mm wide body slides in between the rails.
      for (const y of [unit, unit + 0.98]) {
        for (const z of [-220.5, 1, 220.5]) {
          const height = firstUnit + y * UNIT + 0.4;
          expect(clearanceMm(geometry, [-700, height, z], [1, 0, 0])).toBe(Infinity);
        }
      }
    }
  });

  it.each(LEVELS)(
    'has its front and rear rails on the mounting planes at level %d',
    async (level) => {
      const geometry = await build('rack-frame', {}, level);
      const between = firstUnit + 7 * UNIT;
      for (const z of [-232.3, 232.3]) {
        expect(clearanceMm(geometry, [-700, between, z], [1, 0, 0])).toBeCloseTo(200, 3);
        expect(clearanceMm(geometry, [700, between, z], [-1, 0, 0])).toBeCloseTo(200, 3);
      }
    },
  );

  it('has a hole for a screw at the centre of every unit at inspection detail', async () => {
    const [drilled, plain] = await Promise.all([build('rack-frame'), build('rack-frame', {}, 3)]);
    for (let unit = 0; unit < 42; unit++) {
      const y = firstUnit + (unit + 0.5) * UNIT;
      for (const z of [-232.5, 232.5]) {
        const opening = { center: [-500, y, z], radius: 4.8, inward: [1, 0, 0] } as const;
        expect(openDepthMm(drilled, opening)).toBe(Infinity);
        expect(openDepthMm(plain, opening)).toBeCloseTo(0, 3);
      }
    }
  });

  it.each(LEVELS)(
    'has an opening for cables in the rear of its roof at level %d',
    async (level) => {
      const geometry = await build('rack-frame', {}, level);
      const down = [0, -1, 0] as const;
      // The first surface below the opening is the base.
      expect(clearanceMm(geometry, [280, 2300, 3], down)).toBeCloseTo(2260, 3);
      expect(clearanceMm(geometry, [-280, 2300, 3], down)).toBeCloseTo(100, 3);
    },
  );

  it('may be filled up to the base and the roof', async () => {
    const geometry = await build('rack-frame', { heightMm: 47 * UNIT + 80, unitCount: 47 });
    expectClosed(geometry);
    expectSoundMesh(geometry);
  });
});

describe('server-chassis', () => {
  const forward = [1, 0, 0] as const;

  it.each([
    [4, 3],
    [8, 1],
    [24, 2],
    [1, 1],
  ])('has a grid of %d by %d bays between its cheeks', async (bayColumnCount, bayRowCount) => {
    const geometry = await build('server-chassis', { bayColumnCount, bayRowCount }, 3);
    const depth = (y: number, z: number) => clearanceMm(geometry, [-130, y, z], forward) - 130;
    const width = (1.96 * 0.93 * 220) / bayColumnCount;
    const height = (0.92 * 86) / bayRowCount;
    for (let column = 0; column < bayColumnCount; column++) {
      for (let row = 0; row < bayRowCount; row++) {
        const [y, z] = [3.44 + (row + 0.5) * height, (column + 0.5) * width - 200.508];
        expect(depth(y, z)).toBeCloseTo(-24, 3);
        expect(depth(y, z + width / 2)).toBeGreaterThan(-24);
        expect(depth(y + height / 2, z)).toBeGreaterThan(-24);
      }
    }
    for (const z of [-212, 212]) expect(depth(43, z)).toBeCloseTo(-30, 3);
  });

  it('adds a lever to every bay at inspection detail', async () => {
    const [plain, fine] = await Promise.all([
      build('server-chassis', {}, 3),
      build('server-chassis'),
    ]);
    // The centre of the levers in the first column.
    const z = (0.5 - 0.29) * 100.254 - 200.508;
    for (let row = 0; row < 3; row++) {
      const y = 3.44 + (row + 0.5) * 26.373;
      expect(clearanceMm(plain, [-130, y, z], forward)).toBeCloseTo(106, 3);
      expect(clearanceMm(fine, [-130, y, z], forward)).toBeCloseTo(101.5, 3);
    }
  });

  it('receives screws in slots that are open outwards', async () => {
    const geometry = await build('server-chassis');
    for (const side of [-1, 1]) {
      for (const z of [229.1, 232.5, 240.9]) {
        for (const y of [18.8, 22.225, 25.6]) {
          expect(clearanceMm(geometry, [-130, y, side * z], forward)).toBe(Infinity);
        }
      }
      for (const [y, z] of [
        [18.6, 232.5],
        [25.8, 232.5],
        [22.225, 228.9],
      ] as const) {
        expect(clearanceMm(geometry, [-130, y, side * z], forward)).toBeCloseTo(127, 3);
      }
    }
  });

  it.each([3, 4] as const)('has two power supplies at its rear at level %d', async (level) => {
    const geometry = await build('server-chassis', {}, level);
    const depth = (z: number) => clearanceMm(geometry, [850, 43, z], [-1, 0, 0]);
    expect(depth(60)).toBeCloseTo(100, 3);
    expect(depth(160)).toBeCloseTo(100, 3);
    expect(depth(110)).toBeCloseTo(122.5, 3);
    expect(depth(10)).toBeCloseTo(122.5, 3);
  });
});

describe('cable-tray', () => {
  const down = [0, -1, 0] as const;

  it.each([3, 4] as const)(
    'has equally spaced rungs between its rails at level %d',
    async (level) => {
      const geometry = await build('cable-tray', {}, level);
      for (let i = 0; i < 10; i++) {
        const x = 150 + i * 300;
        expect(clearanceMm(geometry, [x, 115, 3], down)).toBeCloseTo(100, 3);
        expect(clearanceMm(geometry, [x + 14, 115, 3], down)).toBeCloseTo(100, 3);
        expect(clearanceMm(geometry, [x + 16, 115, 3], down)).toBe(Infinity);
        // The distance to the next rung continues across the joint with another tray.
        expect(clearanceMm(geometry, [x + 150, 115, 3], down)).toBe(Infinity);
      }
    },
  );

  it('is closed from a distance, at the height of its rungs', async () => {
    const geometry = await build('cable-tray', {}, 2);
    for (const x of [1, 1502, 2999]) {
      expect(clearanceMm(geometry, [x, 115, 3], down)).toBeCloseTo(100, 3);
    }
  });

  it('folds the upper edges of its rails inwards at inspection detail', async () => {
    const [plain, fine] = await Promise.all([build('cable-tray', {}, 3), build('cable-tray')]);
    // Next to the rail, between two rungs.
    expect(clearanceMm(plain, [300, 115, 140], down)).toBe(Infinity);
    expect(clearanceMm(fine, [300, 115, 140], down)).toBeCloseTo(55, 3);
    expect(clearanceMm(fine, [300, 115, 134], down)).toBe(Infinity);
  });

  it('keeps thick folds clear of high rungs', async () => {
    const geometry = await build('cable-tray', { thicknessMm: 20, rungHeightMm: 50 });
    // Upwards from the rung to the fold above it.
    expect(clearanceMm(geometry, [150, 50.5, 125], [0, 1, 0])).toBeCloseTo(4.5, 3);
  });
});
