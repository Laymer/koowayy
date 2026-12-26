import { Vector3 } from 'three';
import {
  expectClosed,
  expectSoundMesh,
  generate,
  geometryOf,
  grooveVolumeMm3,
  rayHits,
  volumeMm3,
} from './testing';

const CASES = {
  flange: {
    parameters: {
      outerDiameterMm: 220,
      boreDiameterMm: 107,
      thicknessMm: 20,
      boltCircleDiameterMm: 180,
      boltHoleCount: 8,
      boltHoleDiameterMm: 18,
    },
    size: [220, 20, 220],
    minY: -20,
    volume: Math.PI * (110 ** 2 - 53.5 ** 2 - 8 * 9 ** 2) * 20,
  },
  gasket: {
    parameters: { innerDiameterMm: 115, outerDiameterMm: 162, thicknessMm: 2 },
    size: [162, 2, 162],
    minY: 0,
    volume: Math.PI * (81 ** 2 - 57.5 ** 2) * 2,
  },
  washer: {
    parameters: { innerDiameterMm: 17, outerDiameterMm: 30, thicknessMm: 3 },
    size: [30, 3, 30],
    minY: 0,
    volume: Math.PI * (15 ** 2 - 8.5 ** 2) * 3,
  },
  'hex-bolt': {
    parameters: {
      threadDiameterMm: 16,
      lengthMm: 70,
      threadLengthMm: 44,
      pitchMm: 2,
      headAcrossFlatsMm: 24,
      headHeightMm: 10,
    },
    size: [(24 * 2) / Math.sqrt(3), 80, 24],
    minY: -70,
    volume: (Math.sqrt(3) / 2) * 24 ** 2 * 10 + Math.PI * 8 ** 2 * 70,
  },
  'hex-nut': {
    parameters: { threadDiameterMm: 16, heightMm: 13, acrossFlatsMm: 24, pitchMm: 2 },
    size: [(24 * 2) / Math.sqrt(3), 13, 24],
    minY: 0,
    volume: ((Math.sqrt(3) / 2) * 24 ** 2 - Math.PI * 8 ** 2) * 13,
  },
};

describe.each(Object.entries(CASES))('%s generator', (name, expected) => {
  it('has the size and position of the convention', async () => {
    const { bounds } = await generate(name, expected.parameters);
    const size = bounds.getSize(new Vector3()).multiplyScalar(1000).toArray();
    expected.size.forEach((value, axis) => {
      expect(size[axis]).toBeCloseTo(value, 3);
    });
    expect(bounds.min.y * 1000).toBeCloseTo(expected.minY, 3);
  });

  it.each([2, 3, 4] as const)('is a closed solid with outward faces at level %d', async (level) => {
    const measured = volumeMm3(geometryOf(await generate(name, expected.parameters, { level })));
    const grooves = name === 'hex-bolt' && level === 4 ? grooveVolumeMm3(16, 2, 44) : 0;
    expect(Math.abs(measured / (expected.volume - grooves) - 1)).toBeLessThan(
      level === 4 ? 0.02 : 0.12,
    );
  });

  it('is a sound, closed mesh', async () => {
    const geometry = geometryOf(await generate(name, expected.parameters));
    expectSoundMesh(geometry);
    expectClosed(geometry);
  });

  it('is identical for identical parameters', async () => {
    const [first, second] = await Promise.all([
      generate(name, expected.parameters),
      generate(name, expected.parameters),
    ]);
    expect(geometryOf(first).getAttribute('position').array).toEqual(
      geometryOf(second).getAttribute('position').array,
    );
  });

  it.each([0, -1, NaN, Infinity, '16', undefined])('rejects %s for any parameter', async (bad) => {
    for (const parameter of Object.keys(expected.parameters)) {
      await expect(generate(name, { ...expected.parameters, [parameter]: bad })).rejects.toThrow(
        parameter,
      );
    }
  });

  it('rejects unknown parameters', async () => {
    await expect(generate(name, { ...expected.parameters, colour: 1 })).rejects.toThrow('colour');
  });
});

describe('flange', () => {
  it('has open holes at multiples of 45° from +X and solid metal between them', async () => {
    const geometry = geometryOf(await generate('flange', CASES.flange.parameters));
    const isMetal = (angleDegrees: number, radius: number) => {
      const angle = (angleDegrees * Math.PI) / 180;
      return rayHits(
        geometry,
        [Math.cos(angle) * radius, 100, -Math.sin(angle) * radius],
        [0, -1, 0],
      );
    };
    for (let i = 0; i < 8; i++) {
      expect(isMetal(i * 45, 90)).toBe(false);
      expect(isMetal(i * 45 + 22.5, 90)).toBe(true);
    }
    expect(isMetal(0, 10)).toBe(false);
  });

  it.each([
    [{ boltHoleDiameterMm: 50 }, 'outer edge'],
    [{ boreDiameterMm: 175 }, 'bore'],
    [{ boltHoleCount: 40 }, 'overlap'],
    [{ boltHoleCount: 7.5 }, 'boltHoleCount'],
  ])('rejects impossible dimensions %o', async (change, message) => {
    await expect(generate('flange', { ...CASES.flange.parameters, ...change })).rejects.toThrow(
      message,
    );
  });
});
