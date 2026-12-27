import { Box3, Object3D, OrthographicCamera, Scene, Vector3 } from 'three';
import { Lighting } from './lighting';

function setup() {
  const lighting = new Lighting(new Scene());
  lighting.fit(new Box3(new Vector3(-12, 0, -12), new Vector3(12, 12, 12)));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.up.set(0, 0, -1);
  const casters = new Map<Object3D, Box3>();
  const add = (x: number, y: number, z: number) => {
    const object = new Object3D();
    object.castShadow = true;
    casters.set(object, new Box3(new Vector3(x, y, z), new Vector3(x + 0.01, y + 0.01, z + 0.01)));
    return object;
  };
  const draw = (x: number, dirty = false) => {
    camera.position.set(x, 15, 0);
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld();
    return lighting.updateCasters(camera, casters, dirty);
  };
  return { lighting, add, draw, camera };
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
});
