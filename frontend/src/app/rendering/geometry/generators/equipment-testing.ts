import { BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';

/** Typical equipment and helpers for its tests. Never import this file in application code. */

export type Triple = readonly [number, number, number];

export interface EquipmentCase {
  readonly parameters: Readonly<Record<string, number>>;
  readonly min: Triple;
  readonly max: Triple;
  /** Position in millimetres and direction per attachment. */
  readonly attachments: Readonly<Record<string, readonly [Triple, Triple]>>;
  /** Exact volume in cubic millimetres, where the solids do not overlap much. */
  readonly volume?: number;
}

/** Area of the polygon that approximates a small unit circle at the highest level. */
const TWELVE_SIDES = 3;

export const EQUIPMENT = {
  'ball-valve-body': {
    parameters: {
      boreDiameterMm: 100,
      lengthMm: 230,
      bodyDiameterMm: 190,
      flangeDiameterMm: 220,
      flangeThicknessMm: 20,
      boltCircleDiameterMm: 180,
      boltHoleCount: 8,
      boltHoleDiameterMm: 18,
      stemDiameterMm: 24,
      stemHeightMm: 160,
    },
    min: [-110, 0, -110],
    max: [160, 230, 110],
    attachments: {
      inlet: [
        [0, 0, 0],
        [0, -1, 0],
      ],
      outlet: [
        [0, 230, 0],
        [0, 1, 0],
      ],
      stem: [
        [160, 115, 0],
        [1, 0, 0],
      ],
    },
  },
  'pressure-relief-valve': {
    parameters: {
      nominalDiameterMm: 100,
      housingDiameterMm: 180,
      heightMm: 520,
      outletHeightMm: 160,
      outletReachMm: 180,
      flangeDiameterMm: 220,
      flangeThicknessMm: 20,
      flangeBoltCircleDiameterMm: 180,
      flangeBoltCount: 8,
      flangeBoltHoleDiameterMm: 18,
    },
    min: [-110, 0, -110],
    max: [180, 520, 110],
    attachments: {
      inlet: [
        [0, 0, 0],
        [0, -1, 0],
      ],
      outlet: [
        [180, 160, 0],
        [1, 0, 0],
      ],
    },
  },
  handwheel: {
    parameters: {
      outerDiameterMm: 250,
      rimDiameterMm: 22,
      hubDiameterMm: 50,
      hubHeightMm: 35,
      boreDiameterMm: 20,
      spokeCount: 5,
    },
    min: [-125, 0, -125],
    max: [125, 35, 125],
    attachments: {
      stem: [
        [0, 0, 0],
        [0, -1, 0],
      ],
    },
    volume:
      2 * Math.PI * 114 * TWELVE_SIDES * 11 ** 2 +
      Math.PI * (25 ** 2 - 10 ** 2) * 35 +
      5 * TWELVE_SIDES * 7.7 ** 2 * (114 - 17.5),
  },
  'electric-motor': {
    parameters: {
      frameDiameterMm: 260,
      lengthMm: 400,
      finCount: 36,
      finHeightMm: 18,
      shaftDiameterMm: 38,
      shaftLengthMm: 80,
      axisHeightMm: 140,
      footLengthMm: 200,
      footWidthMm: 280,
      footThicknessMm: 15,
    },
    min: [-80, 0, -140],
    max: [400, 270, 140],
    attachments: {
      shaft: [
        [-80, 140, 0],
        [-1, 0, 0],
      ],
      base: [
        [200, 0, 0],
        [0, -1, 0],
      ],
    },
  },
  'round-cover': {
    parameters: { outerDiameterMm: 260, depthMm: 90, wallThicknessMm: 3 },
    min: [-130, 0, -130],
    max: [130, 90, 130],
    attachments: {
      rim: [
        [0, 0, 0],
        [0, -1, 0],
      ],
    },
    // Wall, quarter torus with a corner radius of 39, and lid.
    volume:
      Math.PI * (130 ** 2 - 127 ** 2) * 51 +
      2 * Math.PI * ((Math.PI / 4) * (39 ** 2 - 36 ** 2) * 91 + (39 ** 3 - 36 ** 3) / 3) +
      Math.PI * 91 ** 2 * 3,
  },
  'box-enclosure': {
    parameters: { lengthMm: 160, widthMm: 120, heightMm: 90, lidThicknessMm: 12 },
    min: [-80, 0, -60],
    max: [80, 90, 60],
    attachments: {
      bottom: [
        [0, 0, 0],
        [0, -1, 0],
      ],
    },
    // The body reaches 6 mm into the lid.
    volume:
      (160 * 120 - (4 - Math.PI) * 7.2 ** 2) * 12 + (152.8 * 112.8 - (4 - Math.PI) * 3.6 ** 2) * 84,
  },
  'pressure-vessel': {
    parameters: { outerDiameterMm: 600, lengthMm: 1500, headDepthMm: 150 },
    min: [-300, 0, -300],
    max: [300, 1500, 300],
    attachments: {
      bottom: [
        [0, 0, 0],
        [0, -1, 0],
      ],
      top: [
        [0, 1500, 0],
        [0, 1, 0],
      ],
    },
    volume: Math.PI * 300 ** 2 * (1200 + (4 / 3) * 150),
  },
  'pressure-gauge': {
    parameters: {
      dialDiameterMm: 100,
      depthMm: 45,
      rangeBar: 16,
      stemDiameterMm: 15,
      stemLengthMm: 40,
    },
    min: [-50, 0, -22.5],
    max: [50, 140, 22.5],
    attachments: {
      process: [
        [0, 0, 0],
        [0, -1, 0],
      ],
    },
  },
  'exchanger-plate': {
    parameters: {
      widthMm: 480,
      heightMm: 1100,
      thicknessMm: 4,
      portDiameterMm: 100,
      portSpacingYMm: 850,
      portSpacingZMm: 250,
    },
    min: [0, 0, -240],
    max: [4, 1100, 240],
    attachments: {
      front: [
        [0, 550, 0],
        [-1, 0, 0],
      ],
      back: [
        [4, 550, 0],
        [1, 0, 0],
      ],
    },
  },
  'exchanger-frame': {
    parameters: {
      widthMm: 480,
      heightMm: 1100,
      thicknessMm: 40,
      portDiameterMm: 100,
      portSpacingYMm: 850,
      portSpacingZMm: 250,
      rodHoleDiameterMm: 26,
      rodHoleCount: 5,
    },
    min: [0, 0, -240],
    max: [40, 1100, 240],
    attachments: {
      front: [
        [0, 550, 0],
        [-1, 0, 0],
      ],
      back: [
        [40, 550, 0],
        [1, 0, 0],
      ],
    },
    volume:
      (480 * 1100 - (4 - Math.PI) * 9.6 ** 2 - 4 * Math.PI * 50 ** 2 - 10 * Math.PI * 13 ** 2) * 40,
  },
  'pump-casing': {
    parameters: {
      casingDiameterMm: 300,
      casingWidthMm: 150,
      axisHeightMm: 200,
      suctionBoreDiameterMm: 125,
      suctionReachMm: 140,
      suctionFlangeDiameterMm: 250,
      suctionBoltCircleDiameterMm: 210,
      suctionBoltHoleCount: 8,
      suctionBoltHoleDiameterMm: 18,
      dischargeBoreDiameterMm: 100,
      dischargeHeightMm: 480,
      dischargeFlangeDiameterMm: 220,
      dischargeBoltCircleDiameterMm: 180,
      dischargeBoltHoleCount: 8,
      dischargeBoltHoleDiameterMm: 18,
      flangeThicknessMm: 22,
    },
    min: [-140, 50, -150],
    max: [110, 480, 150],
    attachments: {
      suction: [
        [-140, 200, 0],
        [-1, 0, 0],
      ],
      discharge: [
        [0, 480, 0],
        [0, 1, 0],
      ],
      shaft: [
        [75, 200, 0],
        [1, 0, 0],
      ],
    },
  },
  'rack-frame': {
    parameters: {
      widthMm: 600,
      depthMm: 1200,
      heightMm: 2200,
      postWidthMm: 40,
      railSpacingMm: 465,
      railWidthMm: 16,
      railInsetMm: 100,
      unitCount: 42,
    },
    min: [-600, 0, -300],
    max: [600, 2200, 300],
    attachments: {
      bottom: [
        [0, 0, 0],
        [0, -1, 0],
      ],
      top: [
        [0, 2200, 0],
        [0, 1, 0],
      ],
      mount: [
        [-500, 166.55, 0],
        [-1, 0, 0],
      ],
    },
    // Base, roof with its opening, posts, drilled rails and braces.
    volume:
      1200 * 600 * 40 +
      (1200 * 600 - 336 * 364 + (4 - Math.PI) * 50.4 ** 2) * 40 +
      4 * 40 ** 2 * 2120 +
      4 * (16 ** 2 * 2120 - 42 * 9.6 ** 2 * 16) +
      4 * 1120 * 40 * 20,
  },
  'server-chassis': {
    parameters: {
      widthMm: 482,
      bodyWidthMm: 440,
      heightMm: 86,
      depthMm: 750,
      bezelDepthMm: 30,
      earThicknessMm: 3,
      slotSpacingMm: 465,
      slotHeightMm: 7,
      slotOffsetMm: 22.225,
      bayColumnCount: 4,
      bayRowCount: 3,
    },
    min: [-30, 0, -241],
    max: [750, 86, 241],
    attachments: {
      mount: [
        [0, 0, 0],
        [1, 0, 0],
      ],
    },
  },
  'cable-tray': {
    parameters: {
      widthMm: 300,
      heightMm: 60,
      lengthMm: 3000,
      thicknessMm: 3,
      rungWidthMm: 30,
      rungHeightMm: 15,
      rungCount: 10,
    },
    min: [0, 0, -150],
    max: [3000, 60, 150],
    attachments: {
      start: [
        [0, 0, 0],
        [-1, 0, 0],
      ],
      end: [
        [3000, 0, 0],
        [1, 0, 0],
      ],
    },
  },
  'fan-rotor': {
    parameters: {
      outerDiameterMm: 900,
      hubDiameterMm: 220,
      boreDiameterMm: 40,
      heightMm: 150,
      ringThicknessMm: 12,
      bladePitchDegrees: 25,
      bladeCount: 7,
    },
    min: [-450, 0, -450],
    max: [450, 150, 450],
    attachments: {
      shaft: [
        [0, 0, 0],
        [0, -1, 0],
      ],
    },
  },
} as const satisfies Record<string, EquipmentCase>;

const surface = new MeshBasicMaterial({ side: DoubleSide });

/** Distance in millimetres to the first surface along a ray, or infinity. */
export function clearanceMm(geometry: BufferGeometry, origin: Triple, direction: Triple): number {
  const ray = new Raycaster(
    new Vector3(...origin).multiplyScalar(0.001),
    new Vector3(...direction).normalize(),
  );
  const [first] = ray.intersectObject(new Mesh(geometry, surface));
  return first ? first.distance * 1000 : Infinity;
}

/** Round opening in a face. */
export interface Opening {
  readonly center: Triple;
  readonly radius: number;
  /** Direction into the component. */
  readonly inward: Triple;
}

/** Smallest free depth of an opening, measured at its centre and close to its wall. */
export function openDepthMm(geometry: BufferGeometry, { center, radius, inward }: Opening): number {
  const axis = new Vector3(...inward);
  const across = new Vector3(axis.y, axis.z, axis.x);
  const depths = Array.from({ length: 9 }, (_, i) => {
    const point = across
      .clone()
      .multiplyScalar(i === 8 ? 0 : 0.88 * radius)
      // An odd angle avoids rays along triangle edges.
      .applyAxisAngle(axis, 0.1 + (i * Math.PI) / 4)
      .add(new Vector3(...center))
      .addScaledVector(axis, -1);
    return clearanceMm(geometry, [point.x, point.y, point.z], inward) - 1;
  });
  return Math.min(...depths);
}
