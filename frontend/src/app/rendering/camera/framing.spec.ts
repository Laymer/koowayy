import { Box3, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { boundingSphere, fitDistance, updateClipping } from './framing';

describe('camera framing', () => {
  it.each([
    [1920 / 1080, 'landscape'],
    [390 / 800, 'portrait'],
  ])('keeps the whole sphere in view at aspect %d (%s)', (aspect) => {
    const radius = 5;
    const camera = new PerspectiveCamera(45, aspect, 0.1, 1000);
    camera.position.z = fitDistance(radius, 45, aspect);
    camera.updateMatrixWorld();
    // The tangent point on the silhouette is the widest visible point of a sphere.
    const sin = radius / camera.position.z;
    const cos = Math.sqrt(1 - sin * sin);
    const side = new Vector3(radius * cos, 0, radius * sin).project(camera);
    const top = new Vector3(0, radius * cos, radius * sin).project(camera);
    expect(side.x).toBeLessThan(1);
    expect(top.y).toBeLessThan(1);
    expect(Math.max(side.x, top.y)).toBeGreaterThan(0.85);
  });

  it('gives a point-sized box a usable radius', () => {
    const point = new Box3(new Vector3(1, 1, 1), new Vector3(1, 1, 1));
    expect(boundingSphere(point).radius).toBeGreaterThan(0);
  });

  it('adapts clipping from facility to fastener scale', () => {
    const scene = new Sphere(new Vector3(), 20);
    const camera = new PerspectiveCamera();

    camera.position.set(0, 0, 60);
    updateClipping(camera, new Vector3(), scene);
    expect(camera.near).toBeCloseTo(40);
    expect(camera.far).toBeGreaterThanOrEqual(80);

    camera.position.set(0, 0, 0.1);
    updateClipping(camera, new Vector3(), scene);
    expect(camera.near).toBeCloseTo(0.005);
    expect(camera.far).toBeGreaterThanOrEqual(20.1);
  });

  it('keeps geometry in front of the near plane after panning', () => {
    const bounds = new Box3(new Vector3(-0.05, -0.05, -1), new Vector3(0.05, 0.05, 1));
    const camera = new PerspectiveCamera(45, 1600 / 900, 0.1, 1000);
    const target = new Vector3(1, 0, 0);
    camera.position.set(1, 0, 5);
    camera.lookAt(target);
    updateClipping(camera, target, boundingSphere(bounds));
    camera.updateMatrixWorld();
    for (const z of [-1, 1]) {
      expect(Math.abs(new Vector3(0, 0, z).project(camera).z)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps valid clipping planes when the scene is behind the camera', () => {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 5);
    updateClipping(camera, new Vector3(0, 0, 6), new Sphere(new Vector3(), 1));
    expect(camera.near).toBeGreaterThan(0);
    expect(camera.far).toBeGreaterThan(camera.near);
  });
});
