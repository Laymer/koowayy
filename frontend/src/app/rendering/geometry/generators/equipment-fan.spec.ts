import { BufferGeometry } from 'three';
import { clearanceMm, EQUIPMENT, openDepthMm } from './equipment-testing';
import { boundsMm, expectClosed, expectSoundMesh, generate, geometryOf } from './testing';

const LEVELS = [2, 3, 4] as const;

async function build(
  change: Record<string, number> = {},
  level: (typeof LEVELS)[number] = 4,
): Promise<BufferGeometry> {
  const parameters = { ...EQUIPMENT['fan-rotor'].parameters, ...change };
  return geometryOf(await generate('fan-rotor', parameters, { level }));
}

/**
 * Height of the upper and lower side of the rotor, at an angle about +Y and a sideways offset. The
 * default offset avoids rays along triangle edges.
 */
function sides(geometry: BufferGeometry, angle: number, radius: number, offset = 0.7) {
  const x = radius * Math.cos(angle) + offset * Math.sin(angle);
  const z = -radius * Math.sin(angle) + offset * Math.cos(angle);
  return {
    top: 200 - clearanceMm(geometry, [x, 200, z], [0, -1, 0]),
    bottom: clearanceMm(geometry, [x, -200, z], [0, 1, 0]) - 200,
  };
}

describe('fan-rotor', () => {
  it.each(LEVELS)('has a through bore at level %d', async (level) => {
    const opening = { center: [0, 150, 0], radius: 19.5, inward: [0, -1, 0] } as const;
    expect(openDepthMm(await build({}, level), opening)).toBe(Infinity);
  });

  it.each(LEVELS)('has separate blades from +X at level %d', async (level) => {
    const geometry = await build({}, level);
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * 2 * Math.PI;
      // The blades reach from the hub to the ring.
      for (const radius of [112, 200, 300, 425]) {
        const { top, bottom } = sides(geometry, angle, radius);
        expect(top).toBeGreaterThan(75);
        expect(top).toBeLessThan(95);
        expect(bottom).toBeLessThan(75);
        expect(bottom).toBeGreaterThan(55);
      }
      expect(sides(geometry, angle + Math.PI / 7, 300).top).toBe(-Infinity);
    }
  });

  it.each(LEVELS)('lifts the air when it turns about +Y at level %d', async (level) => {
    const geometry = await build({}, level);
    // Blade 0 moves towards −Z, so its leading edge must be the lower one.
    for (const radius of [150, 250, 400]) {
      const [leading, trailing] = [-15, 15].map((offset) => sides(geometry, 0, radius, offset));
      expect(leading?.top).toBeLessThan((trailing?.top ?? 0) - 10);
    }
  });

  it('twists its blades towards the hub at closer levels', async () => {
    const slope = (geometry: BufferGeometry, radius: number) =>
      (sides(geometry, 0, radius, 10).top - sides(geometry, 0, radius, -10).top) / 20;
    const [far, near] = await Promise.all([build({}, 2), build()]);
    // The tangent of 25° at the tip is 0.47.
    expect(slope(near, 430)).toBeGreaterThan(0.42);
    expect(slope(near, 430)).toBeLessThan(0.56);
    expect(slope(near, 150)).toBeGreaterThan(2 * slope(near, 430));
    expect(slope(far, 430)).toBeCloseTo(0.47, 1);
    expect(slope(far, 150)).toBeCloseTo(slope(far, 430), 2);
  });

  it.each(LEVELS)('has blades with an even thickness at level %d', async (level) => {
    const geometry = await build({}, level);
    // Sides that are folded along different diagonals would cross each other.
    for (let radius = 120; radius <= 420; radius += 7) {
      for (let share = -0.9; share <= 0.9; share += 0.2) {
        const { top, bottom } = sides(geometry, 0, radius, share * 0.2 * radius);
        if (top === -Infinity) continue;
        expect(top - bottom).toBeGreaterThan(8);
      }
    }
  });

  it.each([
    ['one blade', { bladeCount: 1 }],
    ['two blades', { bladeCount: 2 }],
    ['the most blades', { bladeCount: 360 }],
    ['a great height', { heightMm: 5000 }],
    ['a flat shape', { heightMm: 2 }],
    ['steep blades', { bladePitchDegrees: 89.9 }],
    ['flat blades', { bladePitchDegrees: 0.1 }],
    ['a thin hub', { hubDiameterMm: 2, boreDiameterMm: 1 }],
    ['a thin wall around its bore', { boreDiameterMm: 219 }],
    ['a wide hub', { hubDiameterMm: 788 }],
    ['a thin ring', { ringThicknessMm: 0.1 }],
    ['a thick ring', { ringThicknessMm: 320 }],
  ])('stays closed within its bounds with %s', async (_, change) => {
    const parameters = { ...EQUIPMENT['fan-rotor'].parameters, ...change };
    for (const level of LEVELS) {
      const resolved = await generate('fan-rotor', parameters, { level });
      expectClosed(geometryOf(resolved));
      const { min, max } = boundsMm(resolved);
      const height = parameters.heightMm;
      [-450, 0, -450].forEach((value, axis) => {
        expect(min[axis]).toBeCloseTo(value, 2);
      });
      [450, height, 450].forEach((value, axis) => {
        expect(max[axis]).toBeCloseTo(value, 2);
      });
      expectSoundMesh(geometryOf(resolved));
    }
  });
});
