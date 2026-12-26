import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

export interface Coordinates {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Placement relative to the parent assembly: metres, and degrees in XYZ order. */
export interface LocalTransform {
  readonly position: Coordinates;
  readonly rotation: Coordinates;
}

const UNIT_SCALE = new Vector3(1, 1, 1);

export function localMatrix({ position, rotation }: LocalTransform): Matrix4 {
  const euler = new Euler(
    MathUtils.degToRad(rotation.x),
    MathUtils.degToRad(rotation.y),
    MathUtils.degToRad(rotation.z),
    'XYZ',
  );
  return new Matrix4().compose(
    new Vector3(position.x, position.y, position.z),
    new Quaternion().setFromEuler(euler),
    UNIT_SCALE,
  );
}

export interface AssemblyPlacement extends LocalTransform {
  readonly id: string;
  readonly parentId: string | null;
}

/** Resolves nested assembly placements to world matrices, in any input order. */
export function assemblyWorldMatrices(
  assemblies: Iterable<AssemblyPlacement>,
): Map<string, Matrix4> {
  const placements = new Map<string, AssemblyPlacement>();
  for (const assembly of assemblies) placements.set(assembly.id, assembly);
  const world = new Map<string, Matrix4>();

  for (const assembly of placements.values()) {
    // Collect unresolved ancestors iteratively, because nesting depth is unlimited.
    const chain: AssemblyPlacement[] = [];
    const visiting = new Set<string>();
    let current = assembly;
    while (!world.has(current.id)) {
      if (visiting.has(current.id)) throw new Error(`Assembly cycle at ${current.id}`);
      visiting.add(current.id);
      chain.push(current);
      if (current.parentId === null) break;
      const parent = placements.get(current.parentId);
      if (!parent) throw new Error(`Assembly ${current.id} has unknown parent ${current.parentId}`);
      current = parent;
    }
    for (const { id, parentId, ...transform } of chain.reverse()) {
      const matrix = localMatrix(transform);
      const parentMatrix = parentId === null ? undefined : world.get(parentId);
      world.set(id, parentMatrix ? matrix.premultiply(parentMatrix) : matrix);
    }
  }
  return world;
}
