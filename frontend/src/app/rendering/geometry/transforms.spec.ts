import { Matrix4, Vector3 } from 'three';
import fixture from '../../../../../contracts/examples/TransformFixture.json';
import { AssemblyPlacement, assemblyWorldMatrices, localMatrix } from './transforms';

const at = (x: number, y: number, z: number) => ({ x, y, z });

function expectPoint(matrix: Matrix4 | undefined, local: Vector3, expected: number[]) {
  if (!matrix) throw new Error('missing matrix');
  const actual = local.clone().applyMatrix4(matrix).toArray();
  expected.forEach((value, axis) => {
    expect(actual[axis]).toBeCloseTo(value, 10);
  });
}

const placement = (
  id: string,
  parentId: string | null,
  position = at(0, 0, 0),
  rotation = at(0, 0, 0),
): AssemblyPlacement => ({ id, parentId, position, rotation });

describe('transforms', () => {
  it('rotates before translating', () => {
    const matrix = localMatrix({ position: at(10, 0, 0), rotation: at(0, 90, 0) });
    expectPoint(matrix, new Vector3(1, 0, 0), [10, 0, -1]);
  });

  it('applies XYZ rotation order', () => {
    // Rx * Ry * Rz: Z is applied to the point first.
    const matrix = localMatrix({ position: at(0, 0, 0), rotation: at(90, 0, 90) });
    expectPoint(matrix, new Vector3(1, 0, 0), [0, 0, 1]);
  });

  it('composes nested matrices instead of adding angles, in any input order', () => {
    const world = assemblyWorldMatrices([
      placement('child', 'parent', at(2, 0, 0), at(90, 0, 0)),
      placement('parent', 'root', at(0, 1, 0), at(0, 90, 0)),
      placement('root', null, at(5, 0, 0)),
    ]);
    expectPoint(world.get('child'), new Vector3(0, 0, 0), [5, 1, -2]);
    expectPoint(world.get('child'), new Vector3(0, 0, 1), [5, 0, -2]);
  });

  it('matches the shared contract fixture', () => {
    const world = assemblyWorldMatrices(fixture.nodes);
    for (const { id, expectedWorldMatrix } of fixture.nodes) {
      const actual = world.get(id)?.elements;
      expectedWorldMatrix.forEach((value, i) => {
        expect(actual?.[i]).toBeCloseTo(value, 9);
      });
    }
  });

  it('supports deep nesting', () => {
    const depth = 20_000;
    const chain = Array.from({ length: depth }, (_, i) =>
      placement(String(i), i === 0 ? null : String(i - 1), at(1, 0, 0)),
    ).reverse();
    expectPoint(assemblyWorldMatrices(chain).get(String(depth - 1)), new Vector3(), [depth, 0, 0]);
  });

  it('rejects cycles and unknown parents', () => {
    expect(() => assemblyWorldMatrices([placement('a', 'b'), placement('b', 'a')])).toThrow(
      'cycle',
    );
    expect(() => assemblyWorldMatrices([placement('a', 'missing')])).toThrow('unknown parent');
  });
});
