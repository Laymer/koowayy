import { EQUIPMENT, EquipmentCase } from './equipment-testing';
import {
  boundsMm,
  expectClosed,
  expectSoundMesh,
  generate,
  geometryOf,
  volumeMm3,
} from './testing';

const LEVELS = [2, 3, 4] as const;
const CASES: [string, EquipmentCase][] = Object.entries(EQUIPMENT);

describe.each(CASES)('%s generator', (name, expected) => {
  it.each(LEVELS)('has the specified bounds at level %d', async (level) => {
    const { min, max } = boundsMm(await generate(name, expected.parameters, { level }));
    for (const axis of [0, 1, 2]) {
      expect(min[axis]).toBeCloseTo(expected.min[axis] ?? NaN, 3);
      expect(max[axis]).toBeCloseTo(expected.max[axis] ?? NaN, 3);
    }
  });

  it.each(LEVELS)('is a sound, closed mesh at level %d', async (level) => {
    const geometry = geometryOf(await generate(name, expected.parameters, { level }));
    expectSoundMesh(geometry);
    expectClosed(geometry);
  });

  it.each(LEVELS)('has a plausible volume at level %d', async (level) => {
    const volume = volumeMm3(geometryOf(await generate(name, expected.parameters, { level })));
    const box = expected.max.reduce(
      (product, max, i) => product * (max - (expected.min[i] ?? 0)),
      1,
    );
    expect(volume).toBeGreaterThan(0);
    expect(volume).toBeLessThan(box);
    if (expected.volume === undefined) return;
    expect(Math.abs(volume / expected.volume - 1)).toBeLessThan(level === 4 ? 0.02 : 0.12);
  });

  it('uses fewer triangles at lower levels', async () => {
    const [low = 0, middle = 0, high = 0] = await Promise.all(
      LEVELS.map(async (level) => {
        const geometry = geometryOf(await generate(name, expected.parameters, { level }));
        return (geometry.getIndex()?.count ?? 0) / 3;
      }),
    );
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(middle);
    expect(middle).toBeLessThan(high);
    expect(high).toBeLessThan(5000);
  });

  it('has the specified attachments', async () => {
    const { attachments } = await generate(name, expected.parameters);
    expect(attachments.map((point) => point.name)).toEqual(Object.keys(expected.attachments));
    for (const point of attachments) {
      const [position, direction] = expected.attachments[point.name] ?? [];
      point.position.toArray().forEach((value, axis) => {
        expect(value * 1000).toBeCloseTo(position?.[axis] ?? NaN, 6);
      });
      point.direction.toArray().forEach((value, axis) => {
        expect(value).toBeCloseTo(direction?.[axis] ?? NaN, 6);
      });
    }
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

  it('rejects fractions for counts', async () => {
    for (const parameter of Object.keys(expected.parameters)) {
      if (!parameter.endsWith('Count')) continue;
      await expect(generate(name, { ...expected.parameters, [parameter]: 4.5 })).rejects.toThrow(
        parameter,
      );
    }
  });

  it('rejects unknown parameters', async () => {
    await expect(generate(name, { ...expected.parameters, colour: 1 })).rejects.toThrow('colour');
  });
});

describe('impossible equipment', () => {
  it.each<[keyof typeof EQUIPMENT, Record<string, number>, string]>([
    ['ball-valve-body', { boltHoleDiameterMm: 50 }, 'outer edge'],
    ['ball-valve-body', { boreDiameterMm: 170 }, 'cross the bore'],
    ['ball-valve-body', { boltHoleCount: 40 }, 'overlap'],
    ['ball-valve-body', { bodyDiameterMm: 90 }, 'wider than the body'],
    ['ball-valve-body', { lengthMm: 40 }, 'thicker than the valve'],
    ['ball-valve-body', { stemHeightMm: 90 }, 'inside the body'],
    ['ball-valve-body', { stemDiameterMm: 150 }, 'stem is wider'],
    ['pressure-relief-valve', { flangeBoltHoleDiameterMm: 50 }, 'outer edge'],
    ['pressure-relief-valve', { housingDiameterMm: 90 }, 'wider than the body'],
    ['pressure-relief-valve', { outletReachMm: 100 }, 'touches the housing'],
    ['pressure-relief-valve', { outletHeightMm: 60 }, 'crosses the inlet'],
    ['pressure-relief-valve', { outletHeightMm: 100 }, 'below the inlet'],
    ['pressure-relief-valve', { outletReachMm: 120, outletHeightMm: 115 }, 'collide'],
    ['pressure-relief-valve', { heightMm: 250 }, 'higher than the valve'],
    ['handwheel', { boreDiameterMm: 50 }, 'wider than the hub'],
    ['handwheel', { hubDiameterMm: 210 }, 'touches the rim'],
    ['handwheel', { spokeCount: 40 }, 'spokes overlap'],
    ['electric-motor', { finCount: 361 }, 'finCount'],
    ['electric-motor', { finHeightMm: 130 }, 'frame radius'],
    ['electric-motor', { shaftDiameterMm: 230 }, 'shaft is wider'],
    ['electric-motor', { axisHeightMm: 120 }, 'below the feet'],
    ['electric-motor', { footLengthMm: 401 }, 'longer than the motor'],
    ['electric-motor', { footThicknessMm: 140 }, 'thicker than the axis'],
    ['round-cover', { wallThicknessMm: 130, depthMm: 200 }, 'thicker than the radius'],
    ['round-cover', { wallThicknessMm: 90 }, 'thicker than the depth'],
    ['box-enclosure', { lidThicknessMm: 90 }, 'lid is thicker'],
    ['pressure-vessel', { headDepthMm: 751 }, 'heads are deeper'],
    ['pressure-gauge', { stemDiameterMm: 45 }, 'case is deep'],
    ['pressure-gauge', { stemDiameterMm: 41 }, 'too wide for the dial'],
    ['exchanger-plate', { portSpacingZMm: 400 }, 'cross the edge'],
    ['exchanger-plate', { portSpacingYMm: 1000 }, 'cross the edge'],
    ['exchanger-plate', { portSpacingZMm: 100 }, 'ports overlap'],
    ['exchanger-frame', { portSpacingYMm: 1000 }, 'cross the edge'],
    ['exchanger-frame', { rodHoleDiameterMm: 160 }, 'too wide'],
    ['exchanger-frame', { rodHoleCount: 43 }, 'rod holes overlap'],
    ['exchanger-frame', { portSpacingZMm: 330 }, 'cross the ports'],
    ['pump-casing', { suctionBoltHoleDiameterMm: 50 }, 'suction bolt holes cross the outer'],
    ['pump-casing', { dischargeBoreDiameterMm: 170 }, 'discharge bolt holes cross the bore'],
    ['pump-casing', { casingDiameterMm: 120 }, 'wider than the body'],
    ['pump-casing', { suctionReachMm: 90 }, 'suction flange touches'],
    ['pump-casing', { dischargeHeightMm: 360 }, 'discharge flange touches'],
    ['pump-casing', { axisHeightMm: 140 }, 'below the base'],
    [
      'pump-casing',
      { suctionReachMm: 110, suctionFlangeDiameterMm: 390, dischargeHeightMm: 400 },
      'collide',
    ],
    ['rack-frame', { depthMm: 80, railInsetMm: 10 }, 'front posts touch'],
    ['rack-frame', { railWidthMm: 465 }, 'rails overlap'],
    ['rack-frame', { railSpacingMm: 505 }, 'touch the posts'],
    ['rack-frame', { railInsetMm: 585 }, 'front rails touch'],
    ['rack-frame', { unitCount: 48 }, 'higher than the opening'],
    ['server-chassis', { earThicknessMm: 30 }, 'ears are thicker'],
    ['server-chassis', { bodyWidthMm: 458 }, 'cross the body'],
    ['server-chassis', { slotSpacingMm: 482 }, 'outside the ears'],
    ['server-chassis', { slotOffsetMm: 3.5 }, 'cross the edge'],
    ['server-chassis', { slotOffsetMm: 82.5 }, 'cross the edge'],
    ['cable-tray', { thicknessMm: 150 }, 'thicker than the tray'],
    ['cable-tray', { rungHeightMm: 60 }, 'higher than the side rails'],
    ['cable-tray', { rungCount: 100 }, 'leave no openings'],
    ['fan-rotor', { boreDiameterMm: 220 }, 'wider than the hub'],
    ['fan-rotor', { hubDiameterMm: 789 }, 'no room for the blades'],
    ['fan-rotor', { ringThicknessMm: 328 }, 'no room for the blades'],
    ['fan-rotor', { bladePitchDegrees: 90 }, 'steeper than the axis'],
  ])('rejects %s with %o', async (name, change, message) => {
    await expect(generate(name, { ...EQUIPMENT[name].parameters, ...change })).rejects.toThrow(
      message,
    );
  });
});
