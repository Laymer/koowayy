import { Box3, Vector3 } from 'three';
import { CameraRig } from './camera-rig';
import { FacilityPanorama } from './facility-panorama';

const camera = {
  position: { x: 0, y: 200, z: 200 },
  target: { x: 0, y: 8, z: 0 },
  verticalFovDegrees: 55,
};

const station = new Box3(new Vector3(-180, -5, -120), new Vector3(211, 80, 90));
const city = new Box3(new Vector3(749, -5, -756), new Vector3(2549, 430, 364));
const grid = new Box3(new Vector3(209, -1, -224), new Vector3(679, 50, 80));

function setup() {
  const overview = new FacilityPanorama(
    { station: { bounds: station, camera }, city: { bounds: city, camera } },
    [grid],
  );
  const rig = new CameraRig(document.createElement('div'), vi.fn());
  rig.setSceneBounds(station.clone().union(city));
  rig.setRecommendedView(overview.overview);
  rig.showOverview(false);
  return { overview, rig };
}

describe('Facility panorama', () => {
  it('keeps the entire world above the meters as the viewer changes aspect', () => {
    const { overview, rig } = setup();
    for (const width of [2000, 1650, 1100, 600]) {
      rig.resize(width, 1000);
      rig.update();
      rig.camera.updateMatrixWorld();
      expect(overview.localBounds(rig.camera)).toBeNull();
      for (const { min, max } of [station, city, grid]) {
        for (const x of [min.x, max.x])
          for (const y of [min.y, max.y])
            for (const z of [min.z, max.z]) {
              const point = new Vector3(x, y, z).project(rig.camera);
              expect(Math.abs(point.x)).toBeLessThan(0.93);
              expect(point.y).toBeLessThan(0.81);
              expect(point.y).toBeGreaterThan(-0.51);
              expect(Math.abs(point.z)).toBeLessThan(1);
            }
      }
      const left = station.min.clone().project(rig.camera);
      const right = city.max.clone().project(rig.camera);
      expect(right.x - left.x).toBeGreaterThan(1.3);
      expect(rig.controls.target.y).toBeCloseTo(0);
    }
    rig.dispose();
  });

  it('keeps the turbines above the meter rows and the skyline below the toolbar', () => {
    const { rig } = setup();
    for (const [width, height, bottom, top] of [
      [752, 575, 240, 54],
      [390, 437, 125, 99],
    ] as const) {
      rig.resize(width, height);
      rig.update();
      rig.camera.updateMatrixWorld();
      const pixelY = (point: Vector3) => ((1 - point.clone().project(rig.camera).y) * height) / 2;
      expect(pixelY(new Vector3(station.min.x, station.min.y, station.max.z))).toBeLessThanOrEqual(
        height - bottom + 0.001,
      );
      expect(pixelY(new Vector3(city.max.x, city.max.y, city.min.z))).toBeGreaterThan(top);
    }
    rig.dispose();
  });

  it('fits a local shadow map on close views without changing the clipping region', () => {
    const { overview, rig } = setup();
    for (const site of [station, city]) {
      const center = site.getCenter(new Vector3());
      rig.frame(new Box3(center, center.clone().addScalar(1)), {
        direction: new Vector3(0, 1, 0.1),
        animate: false,
      });
      rig.update();
      rig.camera.updateMatrixWorld();
      expect(overview.localBounds(rig.camera)).toEqual(site);
      expect(rig.camera.far).toBeGreaterThan(1000);
    }
    rig.dispose();
  });
});
