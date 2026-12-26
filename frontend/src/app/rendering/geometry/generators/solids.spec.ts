import { Matrix4, Vector3 } from 'three';
import { box, combine, revolve, Y_TO_X, Y_TO_Z } from './solids';
import { expectClosed, expectSoundMesh, volumeMm3 } from './testing';

const cubicMm = 1e9; // These solids are built in metres here.

describe('solids', () => {
  it('revolves a solid cone, whose profile touches the axis', () => {
    const cone = revolve(
      [
        [0, 0],
        [1, 0],
        [0, 3],
      ],
      128,
    );
    expect(volumeMm3(cone) / cubicMm).toBeCloseTo(Math.PI, 1);
    expectSoundMesh(cone);
    expectClosed(cone);
  });

  it('revolves a tube', () => {
    const tube = revolve(
      [
        [1, 0],
        [2, 0],
        [2, 1],
        [1, 1],
      ],
      128,
    );
    expect(volumeMm3(tube) / cubicMm).toBeCloseTo(3 * Math.PI, 1);
    expectSoundMesh(tube);
    expectClosed(tube);
  });

  it('builds and combines boxes', () => {
    const boxes = combine([box([0, 0, 0], [1, 2, 3]), box([5, 5, 5], [6, 6, 6])]);
    expect(volumeMm3(boxes) / cubicMm).toBeCloseTo(7);
    expectSoundMesh(boxes);
    expectClosed(boxes);
  });

  it.each<[string, Matrix4, number[]]>([
    ['X', Y_TO_X, [1, 0, 0]],
    ['Z', Y_TO_Z, [0, 0, 1]],
  ])('turns Y to %s', (_axis, matrix, expected) => {
    const turned = new Vector3(0, 1, 0).applyMatrix4(matrix).toArray();
    expected.forEach((value, i) => {
      expect(turned[i]).toBeCloseTo(value);
    });
  });
});
