import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { pickClosest } from './picking';

/** Cubes of 1 m at the given positions. */
function cubes(...positions: [number, number, number][]): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), positions.length);
  positions.forEach((position, i) => {
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(...position));
  });
  mesh.computeBoundingBox();
  return mesh;
}

/** Looks along the negative Z axis. */
const from = (x: number, y: number, z: number) =>
  new Raycaster(new Vector3(x, y, z), new Vector3(0, 0, -1));

describe('pickClosest', () => {
  it('finds the closest instance, including index zero', () => {
    const near = cubes([0, 0, 5], [9, 0, 0]);
    const far = cubes([0, 0, 0], [0, 0, 2]);
    expect(pickClosest(from(0, 0, 10), [far, near])).toMatchObject({ mesh: near, instanceId: 0 });
    expect(pickClosest(from(0, 0, 4), [far, near])).toMatchObject({ mesh: far, instanceId: 1 });
  });

  it('examines only meshes that can contain the closest hit', () => {
    const meshes = [cubes([0, 0, 0]), cubes([0, 0, 5]), cubes([50, 0, 7])];
    const spies = meshes.map((mesh) => vi.spyOn(mesh, 'raycast'));
    pickClosest(from(0, 0, 10), meshes);
    expect(spies.map(({ mock }) => mock.calls.length)).toEqual([0, 1, 0]);
  });

  it('looks past meshes that only have empty space on the ray', () => {
    const around = cubes([-3, 0, 5], [3, 0, 5]);
    const behind = cubes([0, 0, 0]);
    expect(pickClosest(from(0, 0, 10), [around, behind])?.mesh).toBe(behind);
    expect(pickClosest(from(0, 0, 10), [around])).toBeNull();
  });

  it('compares meshes whose bounds overlap', () => {
    // The bounds of the first mesh start closer, but its instance on the ray is further away.
    const spread = cubes([3, 0, 8], [0, 0, 0]);
    const middle = cubes([0, 0, 4]);
    expect(pickClosest(from(0, 0, 10), [spread, middle])?.mesh).toBe(middle);
  });

  it('works inside the bounds, ignores hidden meshes and keeps the range of the ray', () => {
    const mesh = cubes([0, 0, 6], [0, 0, -6]);
    const raycaster = from(0, 0, 0);
    raycaster.far = 100;
    expect(pickClosest(raycaster, [mesh])?.instanceId).toBe(1);
    expect(raycaster.far).toBe(100);
    mesh.visible = false;
    expect(pickClosest(raycaster, [mesh])).toBeNull();
  });
});
