import {
  BoxGeometry,
  BufferGeometry,
  Camera,
  Color,
  ConeGeometry,
  InstancedMesh,
  Material,
  Matrix4,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { CombinedMesh, Shape, SurfaceMesh } from './combined-mesh';

const TRIANGLES = 4;
const UNSIGNED_SHORT = 0x1403;
const UNSIGNED_INT = 0x1405;

/** Copies of a geometry at the given places on the X axis. */
function shape(geometries: readonly BufferGeometry[], places: number[], castShadow = true): Shape {
  const material = new MeshStandardMaterial({ color: '#ff0000', roughness: 0.25, metalness: 0.5 });
  const mesh: SurfaceMesh = new InstancedMesh(geometries[0], material, places.length);
  places.forEach((x, i) => {
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, 0));
  });
  mesh.castShadow = castShadow;
  return { mesh, geometries };
}

type Command = readonly [indexCount: number, offsetBytes: number, instances: number];

/** Records the commands instead of drawing. */
function fakeRenderer(multiDraw: boolean) {
  const commands: Command[] = [];
  const types = new Set<number>();
  let calls = 0;
  const info = { render: { calls: 0, triangles: 0 } };
  const extension = {
    multiDrawElementsInstancedWEBGL: (
      _mode: number,
      ...[counts, , type, offsets, , instances, , size]: [
        ...[Int32Array, number, number, Int32Array, number, Int32Array, number, number],
      ]
    ) => {
      calls++;
      types.add(type);
      for (let i = 0; i < size; i++) {
        commands.push([counts[i] ?? 0, offsets[i] ?? 0, instances[i] ?? 0]);
      }
    },
  };
  const renderer = {
    info,
    extensions: { has: () => multiDraw, get: () => (multiDraw ? extension : null) },
    getContext: () => ({
      ...{ TRIANGLES, UNSIGNED_SHORT, UNSIGNED_INT },
      drawElementsInstanced: (_mode: number, ...args: [number, number, number, number]) => {
        const [count, type, offset, instances] = args;
        calls++;
        types.add(type);
        commands.push([count, offset, instances]);
      },
    }),
  } as unknown as WebGLRenderer;
  return { renderer, info, types, calls: () => calls, take: () => commands.splice(0) };
}

/** Sees everything between -size and size. */
function cameraFor(size: number): Camera {
  const camera = new OrthographicCamera(-size, size, size, -size, -size, size);
  camera.updateMatrixWorld();
  return camera;
}

const nothing = [new BufferGeometry(), new Material()] as const;
const drawPicture = (mesh: CombinedMesh, renderer: WebGLRenderer, camera: Camera) => {
  mesh.onAfterRender(renderer, new Scene(), camera, ...nothing, null as never);
};
const drawShadow = (mesh: CombinedMesh, renderer: WebGLRenderer) => {
  mesh.onAfterShadow(renderer, new Scene(), cameraFor(1), cameraFor(1), ...nothing, null as never);
};

const box = new BoxGeometry();
const cone = new ConeGeometry(1, 1, 3);
const boxIndices = box.index?.count ?? 0;
const coneIndices = cone.index?.count ?? 0;

describe('CombinedMesh', () => {
  it.each([
    { multiDraw: true, calls: 1 },
    { multiDraw: false, calls: 2 },
  ])('draws every group, with WEBGL_multi_draw: $multiDraw', ({ multiDraw, calls }) => {
    const mesh = new CombinedMesh([shape([box], [0, 3]), shape([cone], [1])]);
    const target = fakeRenderer(multiDraw);
    drawPicture(mesh, target.renderer, cameraFor(10));
    expect(target.take()).toEqual([
      [boxIndices, 0, 2],
      [coneIndices, boxIndices * 2, 1],
    ]);
    expect(target.calls()).toBe(calls);
    expect(target.info.render.triangles).toBe((boxIndices / 3) * 2 + coneIndices / 3);
    expect([...target.types]).toEqual([UNSIGNED_SHORT]);
    mesh.dispose();
  });

  it('leaves out groups outside the view, and small parts in the shadow', () => {
    const near = shape([box], [0]);
    const far = shape([cone], [50], false);
    const mesh = new CombinedMesh([near, far]);
    const { renderer, take, calls } = fakeRenderer(true);
    drawPicture(mesh, renderer, cameraFor(5));
    expect(take()).toEqual([[boxIndices, 0, 1]]);
    drawPicture(mesh, renderer, cameraFor(100));
    expect(take()).toHaveLength(2);
    drawShadow(mesh, renderer);
    expect(take()).toEqual([[boxIndices, 0, 1]]);

    const before = calls();
    near.mesh.geometry = new BoxGeometry(); // Not one of the geometries it was created with.
    drawShadow(mesh, renderer);
    expect(calls()).toBe(before);
    mesh.dispose();
  });

  it('follows the geometry that a group uses now', () => {
    const swapped = shape([box, cone], [0]);
    const mesh = new CombinedMesh([swapped]);
    const { renderer, take } = fakeRenderer(true);
    swapped.mesh.geometry = cone;
    drawPicture(mesh, renderer, cameraFor(10));
    expect(take()).toEqual([[coneIndices, boxIndices * 2, 1]]);
    mesh.dispose();
  });

  it('joins the points, and gives each one the first row of its group', () => {
    const mesh = new CombinedMesh([shape([box], [0, 3]), shape([cone], [1])]);
    const { attributes, index, drawRange, boundingSphere } = mesh.geometry;
    const boxPoints = box.getAttribute('position').count;
    const conePoints = cone.getAttribute('position').count;
    expect(attributes['position']?.count).toBe(boxPoints + conePoints);
    expect([...(attributes['instanceRow']?.array ?? [])]).toEqual([
      ...Array.from({ length: boxPoints }, () => 0),
      ...Array.from({ length: conePoints }, () => 2),
    ]);
    expect(index?.getX(boxIndices)).toBe(boxPoints + (cone.index?.getX(0) ?? NaN));
    expect(drawRange.count).toBe(0); // Three.js itself draws nothing.
    expect(boundingSphere?.center.x).toBeCloseTo(1.5);
    mesh.dispose();
  });

  it('uses large indexes only for many points', () => {
    // Each has about 40,000 points, so only both together need large indexes.
    const large = new BoxGeometry(1, 1, 1, 140, 140, 1);
    const { renderer, types, take } = fakeRenderer(true);
    const single = new CombinedMesh([shape([large], [0])]);
    drawPicture(single, renderer, cameraFor(10));
    expect([...types]).toEqual([UNSIGNED_SHORT]);
    single.dispose();
    take();

    const mesh = new CombinedMesh([shape([large], [0]), shape([large.clone()], [0])]);
    drawPicture(mesh, renderer, cameraFor(10));
    expect([...types]).toEqual([UNSIGNED_SHORT, UNSIGNED_INT]);
    expect(take()[1]?.[1]).toBe((large.index?.count ?? 0) * 4);
    mesh.dispose();
  });

  it('is hidden when there is nothing to draw', () => {
    const empty = new CombinedMesh([]);
    expect(empty.visible).toBe(false);
    empty.dispose();
    const mesh = new CombinedMesh([shape([box], [0])]);
    expect(mesh.visible).toBe(true);
    mesh.dispose();
  });

  it('counts its memory and releases it, but not the geometries of others', () => {
    const source = shape([box], [0, 1]);
    const mesh = new CombinedMesh([source]);
    const points = box.getAttribute('position').count;
    // Positions, normals and rows, small indexes, and five texels per instance.
    expect(mesh.bytes).toBe(points * 7 * 4 + boxIndices * 2 + 2 * 5 * 16);
    const released = vi.fn();
    const kept = vi.fn();
    mesh.geometry.addEventListener('dispose', released);
    mesh.material.addEventListener('dispose', released);
    mesh.customDepthMaterial.addEventListener('dispose', released);
    box.addEventListener('dispose', kept);
    mesh.dispose();
    expect(released).toHaveBeenCalledTimes(3);
    expect(kept).not.toHaveBeenCalled();
    expect(source.mesh.material.color).toEqual(new Color('#ff0000'));
  });
});
