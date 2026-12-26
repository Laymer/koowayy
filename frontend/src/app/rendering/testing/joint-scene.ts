import type { components } from '../../core/contracts/api.generated';

/**
 * Test data: the bolted joint of plan section 11.4 with the placements agreed in issue #9.
 * Used by unit and browser tests only.
 */
type Schemas = components['schemas'];
type Vector = readonly [x: number, y: number, z: number];

export const testId = (group: number, index: number): string =>
  `00000000-0000-4000-8${String(group).padStart(3, '0')}-${String(index).padStart(12, '0')}`;

export const JOINT_ID = testId(4, 1);
export const JOINT_POSITION: Vector = [2, 1, -3];
export const BOLT_IDS = Array.from({ length: 8 }, (_, i) => testId(3, i + 1));
/** Bolts 2 and 3 override the catalogue default. */
export const BOLT_PERCENTAGES = [0.2, 0.35, 0, 0.2, 0.2, 0.2, 0.2, 0.2];
const BOLT_CIRCLE_RADIUS = 0.09;

/** Horizontal position of a bolt relative to the joint, as in the flange generator. */
export function boltOffset(index: number): { x: number; z: number } {
  const angle = (index * Math.PI) / 4;
  return { x: BOLT_CIRCLE_RADIUS * Math.cos(angle), z: -BOLT_CIRCLE_RADIUS * Math.sin(angle) };
}

const bounds: Schemas['Bounds'] = {
  min: { x: 1.89, y: 0.955, z: -3.11 },
  max: { x: 2.11, y: 1.035, z: -2.89 },
};

const materials: Schemas['Material'][] = [
  ['SS316L', 'Stainless steel 316L', '#BFC4C8', 0.9, 0.35],
  ['CS', 'Carbon steel', '#6F7880', 0.75, 0.5],
  ['EPDM', 'EPDM rubber', '#26282A', 0, 0.9],
].map(([code, name, baseColour, metalness, roughness], i) => ({
  id: testId(5, i),
  code: String(code),
  name: String(name),
  description: '',
  baseColour: String(baseColour),
  metalness: Number(metalness),
  roughness: Number(roughness),
}));

function definition(
  index: number,
  code: string,
  name: string,
  materialIndex: number,
  generator: string,
  [length, height, width]: Vector,
  parameters: Record<string, number>,
): Schemas['Definition'] {
  return {
    id: testId(2, index),
    code,
    name,
    description: '',
    category: generator === 'flange' ? 'FLANGE' : 'FASTENER',
    categoryId: testId(1, 1),
    dimensionsMm: { length, width, height },
    weightKg: 0.137,
    material: materials[materialIndex]?.name ?? '',
    materialId: testId(5, materialIndex),
    geometry: { type: 'GENERATED', generator, version: 1, parameters },
    specificProperties: generator === 'hex-bolt' ? { threadPitchMm: 2, strengthClass: '8.8' } : {},
    defaultFailureProbability: { percent: 0.2, period: 'YEAR' },
    revision: 1,
  };
}

const flange = definition(1, 'FL-DN100', 'Flange DN100', 1, 'flange', [220, 20, 220], {
  outerDiameterMm: 220,
  boreDiameterMm: 107,
  thicknessMm: 20,
  boltCircleDiameterMm: 180,
  boltHoleCount: 8,
  boltHoleDiameterMm: 18,
});
const gasket = definition(2, 'GK-DN100', 'Gasket DN100', 2, 'gasket', [162, 2, 162], {
  innerDiameterMm: 115,
  outerDiameterMm: 162,
  thicknessMm: 2,
});
const bolt = definition(16, 'HB-M16', 'Hex bolt M16', 0, 'hex-bolt', [27.713, 80, 24], {
  threadDiameterMm: 16,
  lengthMm: 70,
  threadLengthMm: 44,
  pitchMm: 2,
  headAcrossFlatsMm: 24,
  headHeightMm: 10,
});
const nut = definition(4, 'HN-M16', 'Hex nut M16', 0, 'hex-nut', [27.713, 13, 24], {
  threadDiameterMm: 16,
  heightMm: 13,
  acrossFlatsMm: 24,
  pitchMm: 2,
});
const washer = definition(5, 'WA-M16', 'Washer M16', 0, 'washer', [30, 3, 30], {
  innerDiameterMm: 17,
  outerDiameterMm: 30,
  thicknessMm: 3,
});
const definitions = [flange, gasket, bolt, nut, washer];

function instance(
  id: string,
  instanceCode: string,
  { id: definitionId }: Schemas['Definition'],
  { x, y, z }: { x: number; y: number; z: number },
  percent = 0.2,
  upsideDown = false,
): Schemas['SceneInstance'] {
  const flip = upsideDown ? -1 : 1;
  const [jx, jy, jz] = JOINT_POSITION;
  return {
    id,
    parentAssemblyId: JOINT_ID,
    definitionId,
    instanceCode,
    failureProbability: {
      percent,
      period: 'YEAR',
      source: percent === 0.2 ? 'DEFINITION_DEFAULT' : 'INSTANCE_OVERRIDE',
    },
    properties: {},
    worldMatrix: [1, 0, 0, 0, 0, flip, 0, 0, 0, 0, flip, 0, jx + x, jy + y, jz + z, 1],
  };
}

const around = (code: string, group: number, part: Schemas['Definition'], y: number) =>
  BOLT_IDS.map((_, i) =>
    instance(testId(group, i + 1), `J-101-${code}0${String(i + 1)}`, part, { ...boltOffset(i), y }),
  );

const instances = [
  instance(testId(6, 1), 'J-101-F01', flange, { x: 0, y: 0, z: 0 }),
  instance(testId(6, 2), 'J-101-F02', flange, { x: 0, y: 0.002, z: 0 }, 0.2, true),
  instance(testId(6, 3), 'J-101-G01', gasket, { x: 0, y: 0, z: 0 }),
  ...BOLT_IDS.map((id, i) =>
    instance(
      id,
      `J-101-B0${String(i + 1)}`,
      bolt,
      { ...boltOffset(i), y: 0.025 },
      BOLT_PERCENTAGES[i],
    ),
  ),
  ...around('N', 7, nut, -0.036),
  ...around('W', 8, washer, -0.023),
  ...around('X', 9, washer, 0.022),
];

const assembly: Schemas['SceneAssembly'] = {
  id: JOINT_ID,
  code: 'J-101',
  name: 'Flanged joint DN100',
  description: '',
  assemblyType: 'JOINT',
  bounds,
  properties: {},
  directChildCount: 0,
  descendantAssemblyCount: 0,
  descendantPartCount: instances.length,
  worldMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...JOINT_POSITION, 1],
};

const descriptor: Schemas['ChunkDescriptor'] = {
  id: testId(10, 1),
  assemblyId: JOINT_ID,
  bounds,
  geometricErrorM: 0,
  level: 'L4',
  instanceCount: instances.length,
};

export const jointManifest = (plantId: string, sceneRevision = 1): Schemas['SceneManifest'] => ({
  plantId,
  sceneRevision,
  bounds,
  camera: {
    position: { x: 2.25, y: 1.4, z: -2.7 },
    target: { x: 2, y: 1, z: -3 },
    verticalFovDegrees: 40,
  },
  rootAssemblies: [assembly],
  proxies: [{ assemblyId: JOINT_ID, materialId: testId(5, 1), bounds }],
  rootChunks: [descriptor],
  materials,
});

export const jointChunk = (plantId: string, sceneRevision = 1): Schemas['SceneChunk'] => ({
  plantId,
  sceneRevision,
  chunk: descriptor,
  children: [],
  proxies: [],
  assemblies: [assembly],
  definitions: Object.fromEntries(definitions.map((item) => [item.id, item])),
  instances,
  materials,
});
