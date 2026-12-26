import type { components } from '../../core/contracts/api.generated';
import { jointChunk, testId } from './joint-scene';

/**
 * Test data: systems in a row, each with several flanged joints. A system chunk contains only boxes
 * for its joints. A joint chunk contains the flanges, and its child chunk the fasteners.
 * It follows the rules of issue #22 and can have any size. Used by tests only.
 */
type Schemas = components['schemas'];
type Bounds = Schemas['Bounds'];

export const SYSTEM_DISTANCE = 30;
const JOINT_DISTANCE = 0.5;
const FASTENER_SIZE = 0.024;

export interface StationSize {
  readonly systems: number;
  readonly jointsPerSystem: number;
}

export const systemId = (system: number) => testId(20, system);
export const stationJointId = (system: number, joint: number) => testId(21, system * 1000 + joint);
export const systemChunkId = (system: number) => testId(30, system);
export const jointChunkId = (system: number, joint: number) => testId(31, system * 1000 + joint);
export const fastenerChunkId = (system: number, joint: number) => testId(32, system * 1000 + joint);

/** Joints of a system form a square grid. */
export function stationJointPosition(
  { jointsPerSystem }: StationSize,
  system: number,
  joint: number,
) {
  const columns = Math.ceil(Math.sqrt(jointsPerSystem));
  return {
    x: system * SYSTEM_DISTANCE + (joint % columns) * JOINT_DISTANCE,
    y: 1,
    z: Math.floor(joint / columns) * JOINT_DISTANCE,
  };
}

const jointBounds = (size: StationSize, system: number, joint: number): Bounds => {
  const { x, y, z } = stationJointPosition(size, system, joint);
  return {
    min: { x: x - 0.11, y: y - 0.045, z: z - 0.11 },
    max: { x: x + 0.11, y: y + 0.035, z: z + 0.11 },
  };
};

const union = (all: readonly Bounds[]): Bounds => {
  const pick = (end: 'min' | 'max', axis: 'x' | 'y' | 'z') =>
    Math[end](...all.map((bounds) => bounds[end][axis]));
  return {
    min: { x: pick('min', 'x'), y: pick('min', 'y'), z: pick('min', 'z') },
    max: { x: pick('max', 'x'), y: pick('max', 'y'), z: pick('max', 'z') },
  };
};

const range = (length: number) => Array.from({ length }, (_, i) => i);

export class StationScene {
  private readonly joint: Schemas['SceneChunk'];

  constructor(
    private readonly plantId: string,
    readonly size: StationSize,
    readonly revision = 1,
  ) {
    this.joint = jointChunk(plantId);
  }

  get partCount(): number {
    return this.size.systems * this.size.jointsPerSystem * this.joint.instances.length;
  }

  manifest(): Schemas['SceneManifest'] {
    const systems = range(this.size.systems);
    const bounds = union(systems.map((system) => this.systemBounds(system)));
    const center = (bounds.min.x + bounds.max.x) / 2;
    return {
      plantId: this.plantId,
      sceneRevision: this.revision,
      bounds,
      camera: {
        position: { x: center, y: 20 + bounds.max.x / 2, z: 20 + bounds.max.x / 2 },
        target: { x: center, y: 1, z: 0 },
        verticalFovDegrees: 45,
      },
      rootAssemblies: systems.map((system) => this.system(system)),
      proxies: systems.map((system) => this.proxy(systemId(system), this.systemBounds(system))),
      rootChunks: systems.map((system) => ({
        id: systemChunkId(system),
        assemblyId: systemId(system),
        bounds: this.systemBounds(system),
        geometricErrorM: 0.3,
        level: 'L2' as const,
        instanceCount: 0,
      })),
      materials: this.joint.materials,
    };
  }

  /** Undefined for an unknown chunk. */
  chunk(id: string): Schemas['SceneChunk'] | undefined {
    const number = Number(id.slice(-12));
    const [system, joint] = [Math.floor(number / 1000), number % 1000];
    if (id === systemChunkId(number)) return this.systemChunk(number);
    if (id === jointChunkId(system, joint)) return this.jointChunk(system, joint);
    if (id === fastenerChunkId(system, joint)) return this.fastenerChunk(system, joint);
    return undefined;
  }

  private systemChunk(system: number): Schemas['SceneChunk'] {
    const joints = range(this.size.jointsPerSystem);
    return {
      ...this.empty(systemChunkId(system), systemId(system), this.systemBounds(system), 0.3, 'L2'),
      children: joints.map((joint) => this.jointDescriptor(system, joint)),
      proxies: joints.map((joint) =>
        this.proxy(stationJointId(system, joint), jointBounds(this.size, system, joint)),
      ),
      assemblies: [
        this.system(system),
        ...joints.map((joint) => this.jointAssembly(system, joint)),
      ],
    };
  }

  private jointChunk(system: number, joint: number): Schemas['SceneChunk'] {
    const descriptor = this.jointDescriptor(system, joint);
    return {
      ...this.empty(descriptor.id, descriptor.assemblyId, descriptor.bounds, FASTENER_SIZE, 'L3'),
      children: [this.fastenerDescriptor(system, joint)],
      ...this.parts(system, joint, false),
      chunk: descriptor,
    };
  }

  private fastenerChunk(system: number, joint: number): Schemas['SceneChunk'] {
    const descriptor = this.fastenerDescriptor(system, joint);
    return {
      ...this.empty(descriptor.id, descriptor.assemblyId, descriptor.bounds, 0, 'L4'),
      ...this.parts(system, joint, true),
      chunk: descriptor,
    };
  }

  private jointDescriptor(system: number, joint: number): Schemas['ChunkDescriptor'] {
    return {
      id: jointChunkId(system, joint),
      assemblyId: stationJointId(system, joint),
      bounds: jointBounds(this.size, system, joint),
      geometricErrorM: FASTENER_SIZE,
      level: 'L3',
      instanceCount: this.joint.instances.filter((part) => !this.isFastener(part)).length,
    };
  }

  private fastenerDescriptor(system: number, joint: number): Schemas['ChunkDescriptor'] {
    return {
      ...this.jointDescriptor(system, joint),
      id: fastenerChunkId(system, joint),
      geometricErrorM: 0,
      level: 'L4',
      instanceCount: this.joint.instances.filter((part) => this.isFastener(part)).length,
    };
  }

  private isFastener({ definitionId }: Schemas['SceneInstance']): boolean {
    return (
      this.joint.definitions[definitionId]?.category === 'FASTENER' && !this.isGasket(definitionId)
    );
  }

  private isGasket(definitionId: string): boolean {
    return this.joint.definitions[definitionId]?.code === 'GK-DN100';
  }

  private parts(system: number, joint: number, fasteners: boolean) {
    const { x, y, z } = stationJointPosition(this.size, system, joint);
    const [origin] = this.joint.assemblies;
    const [ox = 0, oy = 0, oz = 0] = origin?.worldMatrix.slice(12) ?? [];
    const instances = this.joint.instances
      .filter((part) => this.isFastener(part) === fasteners)
      .map((part): Schemas['SceneInstance'] => {
        const [px = 0, py = 0, pz = 0] = part.worldMatrix.slice(12);
        const number = String(system * 1000 + joint).padStart(6, '0');
        return {
          ...part,
          // Joint number and original number together are unique.
          id: `${part.id.slice(0, 24)}${number}${part.id.slice(30)}`,
          parentAssemblyId: stationJointId(system, joint),
          instanceCode: `S${String(system)}-${String(joint)}-${part.instanceCode.slice(6)}`,
          worldMatrix: [...part.worldMatrix.slice(0, 12), px - ox + x, py - oy + y, pz - oz + z, 1],
        };
      });
    const used = new Set(instances.map(({ definitionId }) => definitionId));
    return {
      instances,
      definitions: Object.fromEntries(
        Object.entries(this.joint.definitions).filter(([id]) => used.has(id)),
      ),
      assemblies: [this.jointAssembly(system, joint)],
    };
  }

  private empty(
    id: string,
    assemblyId: string,
    bounds: Bounds,
    geometricErrorM: number,
    level: Schemas['ChunkDescriptor']['level'],
  ): Schemas['SceneChunk'] {
    return {
      plantId: this.plantId,
      sceneRevision: this.revision,
      chunk: { id, assemblyId, bounds, geometricErrorM, level, instanceCount: 0 },
      children: [],
      proxies: [],
      assemblies: [],
      definitions: {},
      instances: [],
      materials: this.joint.materials,
    };
  }

  private systemBounds(system: number): Bounds {
    return union(
      range(this.size.jointsPerSystem).map((joint) => jointBounds(this.size, system, joint)),
    );
  }

  private proxy(assemblyId: string, bounds: Bounds): Schemas['SceneProxy'] {
    return { assemblyId, bounds, materialId: this.joint.materials[1]?.id ?? '' };
  }

  private system(system: number): Schemas['SceneAssembly'] {
    return {
      ...this.assembly(systemId(system), `S${String(system)}`, this.systemBounds(system)),
      directChildCount: this.size.jointsPerSystem,
      descendantAssemblyCount: this.size.jointsPerSystem,
      descendantPartCount: this.size.jointsPerSystem * this.joint.instances.length,
    };
  }

  private jointAssembly(system: number, joint: number): Schemas['SceneAssembly'] {
    return this.assembly(
      stationJointId(system, joint),
      `S${String(system)}-${String(joint)}`,
      jointBounds(this.size, system, joint),
    );
  }

  private assembly(id: string, code: string, bounds: Bounds): Schemas['SceneAssembly'] {
    const [template] = this.joint.assemblies;
    if (!template) throw new Error('The joint has no assembly');
    return { ...template, id, code, name: `Assembly ${code}`, bounds };
  }
}
