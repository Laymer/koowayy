import {
  Box3,
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  DirectionalLight,
  Object3D,
  OrthographicCamera,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { CombinedMesh } from '../scene/combined-mesh';
import { Lighting, ShadowCasters, ShadowGroup } from './lighting';

function setup() {
  const scene = new Scene();
  const lighting = new Lighting(scene);
  const sceneBounds = new Box3(new Vector3(-12, 0, -12), new Vector3(12, 12, 12));
  lighting.fit(sceneBounds);
  // Model Three's depth target and projection without creating a graphics context.
  const allocate = () => {
    const key = scene.children.find((child) => child instanceof DirectionalLight);
    if (!key) throw new Error('Missing directional light');
    scene.updateMatrixWorld();
    key.shadow.updateMatrices(key);
    const map = new WebGLRenderTarget(2048, 2048);
    key.shadow.map = map;
    return { map, matrix: key.shadow.matrix };
  };
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.up.set(0, 0, -1);
  const casters = new ShadowCasters();
  const add = (x: number, y: number, z: number) => {
    const object = new Object3D();
    object.castShadow = true;
    const bounds = new Box3(new Vector3(x, y, z), new Vector3(x + 0.01, y + 0.01, z + 0.01));
    casters.set(object, { bounds, batches: [{ mesh: new Object3D(), bounds }] });
    return object;
  };
  const group = (...objects: Object3D[]) => {
    const chunk = new Object3D();
    const result: ShadowGroup = { bounds: new Box3(), batches: [] };
    for (const mesh of objects) {
      const bounds = casters.get(mesh)?.bounds;
      if (!bounds) throw new Error('Missing test caster');
      casters.delete(mesh);
      result.bounds.union(bounds);
      result.batches.push({ mesh, bounds });
    }
    casters.set(chunk, result);
    return chunk;
  };
  const draw = (x: number, dirty = false, renderer?: WebGLRenderer) => {
    camera.position.set(x, 15, 0);
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld();
    return lighting.updateCasters(camera, casters, dirty, renderer);
  };
  const change = (object: Object3D) => {
    const bounds = casters.get(object)?.bounds;
    if (!bounds) throw new Error('Missing test caster');
    casters.changes.add(bounds);
    return bounds;
  };
  return { lighting, scene, add, draw, camera, group, casters, sceneBounds, allocate, change };
}

describe('Lighting', () => {
  it('counts the colour and depth textures of the shadow map', () => {
    const lighting = new Lighting(new Scene());
    expect(lighting.shadowBytes).toBe(2048 * 2048 * 8);
    lighting.dispose();
  });

  it('keeps shadows reaching the floor from outside the view, including filtered edges', () => {
    const { lighting, add, draw } = setup();
    const visible = add(0, 1, 0);
    // At ground level the shadow is at (0.6, 0, 0.6), inside the two-metre view.
    const above = add(3, 4, 2);
    const low = add(3, 1, 2);
    const away = add(-3, 4, -2);
    // The light spans 36 metres. A 6 cm gap requires both bias and filtering allowances.
    const filtered = add(-1.07, 0, 0);
    const outside = add(-1.1, 0, 0);
    expect(draw(0, true)).toBe(true);
    expect(visible.castShadow).toBe(true);
    expect(above.castShadow).toBe(true);
    expect(low.castShadow).toBe(false);
    expect(away.castShadow).toBe(false);
    expect(filtered.castShadow).toBe(true);
    expect(outside.castShadow).toBe(false);
    lighting.dispose();
  });

  it('rebuilds on entry or scene changes and keeps the map through other camera motion', () => {
    const { lighting, add, draw, camera } = setup();
    const object = add(4, 1, 0);
    expect(draw(0, true)).toBe(true);
    expect(object.castShadow).toBe(false);
    expect(draw(0)).toBe(false);
    expect(draw(1)).toBe(false);
    // The shadow enters before the caster itself.
    expect(draw(2.5)).toBe(true);
    expect(object.castShadow).toBe(true);
    expect(draw(0)).toBe(false);
    expect(draw(0, true)).toBe(true);
    expect(object.castShadow).toBe(false);
    camera.right = 5;
    camera.updateProjectionMatrix();
    expect(draw(0)).toBe(true);
    expect(object.castShadow).toBe(true);
    lighting.dispose();
  });

  it('keeps shadows crossing into view from a second batch of a visible chunk', () => {
    const { lighting, add, draw, group } = setup();
    const near = add(0, 1, 0);
    const above = add(3, 4, 2);
    const far = add(4, 1, 0);
    const chunk = group(near, above, far);
    expect(draw(0, true)).toBe(true);
    expect(chunk.castShadow).toBe(true);
    expect(near.castShadow).toBe(true);
    expect(above.castShadow).toBe(true);
    expect(far.castShadow).toBe(false);
    expect(draw(1)).toBe(false);
    expect(draw(2.5)).toBe(true);
    expect(far.castShadow).toBe(true);
    expect(near.castShadow).toBe(false);
    expect(draw(9, true)).toBe(true);
    expect(chunk.castShadow).toBe(false);
    expect(draw(0)).toBe(true);
    expect(chunk.castShadow).toBe(true);
    expect(near.castShadow).toBe(true);
    expect(far.castShadow).toBe(false);
    lighting.dispose();
  });

  it('scissors depth updates and redraws only the batches overlapping a removed caster', () => {
    const { lighting, add, draw, group, casters, sceneBounds, allocate, change } = setup();
    const lower = add(0, 0, 0);
    const upper = add(0.6, 1, 0.35);
    const adjacent = add(0.6, 0, 0.35);
    const chunk = group(lower, adjacent);
    const separate = add(-0.6, 0, 0.35);
    const { map, matrix } = allocate();
    expect(draw(0, true)).toBe(true);
    expect(map.scissorTest).toBe(false);
    expect([chunk, lower, upper, adjacent, separate].every((o) => o.castShadow)).toBe(true);

    const box = change(upper).clone().applyMatrix4(matrix);
    casters.delete(upper);
    lighting.fit(sceneBounds.clone());
    expect(draw(0, true)).toBe(true);
    expect(casters.changes.size).toBe(0);
    expect(map.scissorTest).toBe(true);
    const { x, y, width, height } = map.scissor;
    expect(x).toBeLessThan(box.min.x * map.width);
    expect(y).toBeLessThan(box.min.y * map.height);
    expect(x + width).toBeGreaterThan(box.max.x * map.width);
    expect(y + height).toBeGreaterThan(box.max.y * map.height);
    expect(width * height).toBeLessThan(32);
    expect(chunk.castShadow).toBe(true);
    expect(lower.castShadow).toBe(true);
    expect(adjacent.castShadow).toBe(false);
    expect(separate.castShadow).toBe(false);
    expect(draw(0)).toBe(false);
    lighting.dispose();
  });

  it('submits fewer instanced shadow triangles for a local change within a visible chunk', () => {
    const { lighting, scene, draw, camera, casters, allocate } = setup();
    allocate();
    const geometry = new BoxGeometry(0.01, 0.01, 0.01);
    const material = new MeshStandardMaterial();
    const batches = [-0.8, -0.4, 0, 0.4, 0.8].map((x) => {
      const mesh = new InstancedMesh(geometry, material, 1);
      mesh.setMatrixAt(0, new Matrix4().makeTranslation(x, 0.5, 0));
      mesh.castShadow = true;
      mesh.computeBoundingBox();
      if (!mesh.boundingBox) throw new Error('Missing bounds');
      return { mesh, bounds: mesh.boundingBox, geometries: [geometry] };
    });
    const object = new CombinedMesh(batches);
    const bounds = batches.reduce((box, batch) => box.union(batch.bounds), new Box3());
    casters.set(object, { bounds, batches });
    const submit = () => {
      expect(draw(0, true)).toBe(true);
      expect(object.castShadow).toBe(true);
      const drawElementsInstanced = vi.fn();
      const info = { render: { triangles: 0, calls: 0 } };
      const renderer = {
        info,
        extensions: { has: () => false },
        getContext: () => ({ drawElementsInstanced }),
      } as unknown as WebGLRenderer;
      object.onAfterShadow(renderer, scene, camera, camera, geometry, material, null as never);
      return { calls: drawElementsInstanced.mock.calls.length, triangles: info.render.triangles };
    };
    expect(submit()).toEqual({ calls: 5, triangles: 60 });
    casters.changes.add(
      new Box3().setFromCenterAndSize(new Vector3(0, 0.5, 0), new Vector3(0.1, 0.1, 0.1)),
    );
    expect(submit()).toEqual({ calls: 1, triangles: 12 });
    expect(batches.every(({ mesh }) => mesh.visible && mesh.count === 1)).toBe(true);
    object.dispose();
    geometry.dispose();
    material.dispose();
    lighting.dispose();
  });

  it('remembers omitted batches across unrelated partial updates and restores all entering shadows', () => {
    const { lighting, add, draw, group, allocate, change } = setup();
    const near = add(0, 1, 0);
    const far = add(4, 1, 0);
    const chunk = group(near, far);
    const other = add(-0.8, 1, 0);
    const arriving = add(3.2, 1, 0);
    const { map } = allocate();
    expect(draw(0, true)).toBe(true);
    expect(far.castShadow).toBe(false);
    expect(arriving.castShadow).toBe(false);
    change(other);
    expect(draw(0)).toBe(true);
    expect(map.scissorTest).toBe(true);
    expect(chunk.castShadow).toBe(false);
    expect(other.castShadow).toBe(true);
    expect(draw(2.5)).toBe(true);
    expect(map.scissorTest).toBe(true);
    expect(chunk.castShadow).toBe(true);
    expect(far.castShadow).toBe(true);
    expect(arriving.castShadow).toBe(true);
    expect(near.castShadow).toBe(false);
    change(other);
    expect(draw(0, true)).toBe(true);
    expect(near.castShadow).toBe(true);
    expect(other.castShadow).toBe(true);
    lighting.dispose();
  });

  it('preserves the gap between distant changes and restores the target before drawing', () => {
    const { lighting, add, draw, casters, allocate, change, group } = setup();
    const west = add(-0.9, 0, 0);
    const east = add(0.9, 0, 0);
    const middle = add(0, 0, 0);
    const lower = add(-0.9, 0, 0);
    const right = add(0.9, 0, 0);
    const gap = add(0, 0, 0);
    const combined = group(lower, right, gap);
    const { map, matrix } = allocate();
    const cleared: Vector4[] = [];
    const scissor = new Vector4();
    const previous = new WebGLRenderTarget(1, 1);
    const setRenderTarget = vi.fn();
    const setScissorTest = vi.fn();
    const renderer = {
      getRenderTarget: () => previous,
      setRenderTarget,
      state: {
        scissor: (rect: Vector4) => scissor.copy(rect),
        setScissorTest,
      },
      clearDepth: () => cleared.push(scissor.clone()),
    } as unknown as WebGLRenderer;
    expect(draw(0, true, renderer)).toBe(true);
    const first = change(west);
    const last = change(east);
    casters.changes.add(first.clone());
    casters.delete(west);
    casters.delete(east);
    expect(draw(0, true, renderer)).toBe(true);
    expect(setRenderTarget.mock.calls).toEqual([[map], [previous]]);
    expect(cleared).toHaveLength(1);
    for (const [bounds, rect] of [
      [first, map.scissor],
      [last, scissor],
    ] as const) {
      const centre = bounds.getCenter(new Vector3()).applyMatrix4(matrix).multiplyScalar(map.width);
      expect(centre.x).toBeGreaterThan(rect.x);
      expect(centre.y).toBeGreaterThan(rect.y);
      expect(centre.x).toBeLessThan(rect.x + rect.width);
      expect(centre.y).toBeLessThan(rect.y + rect.height);
    }
    expect(setScissorTest).not.toHaveBeenCalled();
    casters.beforeShadow(renderer);
    casters.beforeShadow(renderer);
    expect(setScissorTest.mock.calls).toEqual([[false]]);
    expect(combined.castShadow).toBe(true);
    expect(lower.castShadow).toBe(true);
    expect(right.castShadow).toBe(true);
    expect(gap.castShadow).toBe(false);
    expect(middle.castShadow).toBe(false);
    expect(draw(0)).toBe(false);
    previous.dispose();
    lighting.dispose();
  });

  it('bounds extra clears even when the last casters leave in many separate regions', () => {
    const { lighting, add, draw, allocate, change, casters } = setup();
    const objects = Array.from({ length: 40 }, (_, i) => add(0.2 * i - 4, 0, 0));
    allocate();
    draw(0, true);
    for (const object of objects) change(object);
    casters.clear();
    const clearDepth = vi.fn();
    const renderer = {
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
      state: { scissor: vi.fn() },
      clearDepth,
    } as unknown as WebGLRenderer;
    expect(draw(0, true, renderer)).toBe(true);
    expect(clearDepth).toHaveBeenCalledTimes(23);
    // No caster callback ran. The next update must start with a clean state.
    expect(draw(0, true, renderer)).toBe(true);
    expect(casters.separateRegions).toBe(false);
    lighting.dispose();
  });

  it('redraws all visible casters on context recovery, light movement or unknown damage', () => {
    const { lighting, add, draw, casters, sceneBounds, allocate, change } = setup();
    const first = add(-0.9, 0, 0);
    const second = add(0.9, 0, 0);
    const { map } = allocate();
    draw(0, true);
    for (const reset of [
      () => {
        lighting.invalidate();
      },
      () => {
        casters.unbounded = true;
      },
      () => {
        lighting.fit(sceneBounds.clone().expandByScalar(1));
      },
    ]) {
      change(first);
      expect(draw(0, true)).toBe(true);
      expect(map.scissorTest).toBe(true);
      expect(second.castShadow).toBe(false);
      change(first);
      reset();
      expect(draw(0, true)).toBe(true);
      expect(map.scissorTest).toBe(false);
      expect(second.castShadow).toBe(true);
    }
    expect(draw(0, true)).toBe(true);
    expect(map.scissorTest).toBe(false);
    lighting.dispose();
  });
});
