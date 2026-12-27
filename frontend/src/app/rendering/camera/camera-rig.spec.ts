import { Box3, Vector3 } from 'three';
import { CameraRig } from './camera-rig';

const box = (center: Vector3, size: number) =>
  new Box3().setFromCenterAndSize(center, new Vector3(size, size, size));

function setup() {
  let time = 0;
  const onChange = vi.fn();
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientHeight', { value: 900 });
  element.setPointerCapture = () => undefined; // The simulated pointer is not a real one.
  const rig = new CameraRig(element, onChange, () => time);
  rig.resize(1600, 900);
  rig.setSceneBounds(box(new Vector3(), 40));
  return {
    rig,
    element,
    onChange,
    advance: (ms: number) => {
      time += ms;
      rig.update();
    },
  };
}

describe('CameraRig', () => {
  it('jumps to the overview without animation', () => {
    const { rig } = setup();
    rig.showOverview(false);
    rig.update();
    expect(rig.controls.target.length()).toBeCloseTo(0);
    expect(rig.camera.position.length()).toBeGreaterThan(40);
    rig.dispose();
  });

  it('moves smoothly to a focused part and stops there', () => {
    const { rig, onChange, advance } = setup();
    rig.showOverview(false);
    rig.update();
    const part = new Vector3(3, 1, -2);
    rig.frame(box(part, 0.05));

    advance(200);
    const halfway = rig.controls.target.distanceTo(part);
    expect(halfway).toBeGreaterThan(0.1);
    expect(halfway).toBeLessThan(part.length());

    advance(1000);
    expect(rig.controls.target.distanceTo(part)).toBeCloseTo(0);
    expect(rig.camera.position.distanceTo(part)).toBeLessThan(0.3);

    advance(16);
    onChange.mockClear();
    advance(16);
    expect(onChange).not.toHaveBeenCalled();
    rig.dispose();
  });

  it('fits an elongated region above the content that covers the view', () => {
    const { rig } = setup();
    const region = new Box3(new Vector3(-400, 0, -60), new Vector3(400, 40, 60));
    const direction = new Vector3(0.3, 0.55, 1);
    const corners = () => {
      rig.camera.updateMatrixWorld();
      return [region.min.x, region.max.x].flatMap((x) =>
        [region.min.y, region.max.y].flatMap((y) =>
          [region.min.z, region.max.z].map((z) => new Vector3(x, y, z).project(rig.camera)),
        ),
      );
    };
    rig.setSceneBounds(region);
    rig.frame(region, { direction, animate: false });
    const loose = rig.controls.getDistance();
    rig.frame(region, { direction, animate: false, tight: true, covered: 0.3 });
    expect(rig.controls.getDistance()).toBeLessThan(loose);
    for (const { x, y } of corners()) {
      expect(Math.abs(x)).toBeLessThan(1);
      expect(y).toBeLessThan(1);
      expect(y).toBeGreaterThan(-0.4); // The lowest 30 % end here.
    }
    rig.dispose();
  });

  it('draws a movement close to a small part to its end', () => {
    const { rig, onChange } = setup();
    rig.frame(box(new Vector3(3, 1, -2), 0.05), { animate: false });
    rig.update();
    const start = rig.controls.getAzimuthalAngle();
    // The same as dragging the pointer a little.
    (rig.controls as unknown as { _rotateLeft(angle: number): void })._rotateLeft(0.05);
    let frames = 0;
    do {
      onChange.mockClear();
      rig.update();
      frames++;
    } while (onChange.mock.calls.length > 0 && frames < 500);
    expect(frames).toBeLessThan(120);
    expect(start - rig.controls.getAzimuthalAngle()).toBeCloseTo(0.05, 3);
    rig.dispose();
  });

  it('lets user input interrupt a transition', () => {
    const { rig, advance } = setup();
    rig.showOverview(false);
    rig.update();
    rig.frame(box(new Vector3(10, 0, 0), 1));
    advance(100);
    rig.controls.dispatchEvent({ type: 'start' });
    const stopped = rig.controls.target.clone();
    advance(1000);
    expect(rig.controls.target.distanceTo(stopped)).toBeCloseTo(0);
    rig.dispose();
  });

  it('ends a drag and its swing when it is stopped', () => {
    const { rig, element } = setup();
    rig.showOverview(false);
    rig.update();
    const overview = rig.camera.position.clone();
    const moveTo = (clientX: number) => {
      document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX }));
    };
    element.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 100 }));
    moveTo(300);
    rig.update();
    expect(rig.camera.position.distanceTo(overview)).toBeGreaterThan(1);

    rig.stop();
    rig.showOverview(false);
    moveTo(500);
    rig.update();
    rig.update();
    expect(rig.camera.position.distanceTo(overview)).toBeCloseTo(0);
    rig.dispose();
  });

  it('ignores empty bounds', () => {
    const { rig } = setup();
    const before = rig.camera.position.clone();
    rig.frame(new Box3(), { animate: false });
    expect(rig.camera.position).toEqual(before);
    rig.dispose();
  });

  it('still fits the scene after the view becomes narrow', () => {
    const { rig } = setup();
    rig.setSceneBounds(box(new Vector3(), 2));
    rig.resize(200, 1000);
    rig.showOverview(false);
    rig.update();
    rig.camera.updateMatrixWorld();
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        for (const z of [-1, 1]) {
          const corner = new Vector3(x, y, z).project(rig.camera);
          expect(Math.max(Math.abs(corner.x), Math.abs(corner.y))).toBeLessThan(1);
        }
      }
    }
    rig.dispose();
  });

  it('refits panoramic overviews on resize without changing the user’s camera', () => {
    const { rig } = setup();
    const view = {
      position: { x: 0, y: 5, z: 100 },
      target: { x: 0, y: 5, z: 0 },
      verticalFovDegrees: 55,
    };
    rig.setRecommendedView(view, 1.65);
    rig.showOverview(false);
    expect(rig.camera.position.z).toBeCloseTo(100);
    rig.resize(600, 600);
    expect(rig.camera.position.z).toBeCloseTo(165);
    rig.resize(400, 800);
    expect(rig.camera.position.z).toBeCloseTo(330);
    rig.controls.dispatchEvent({ type: 'start' });
    rig.camera.position.x = 23;
    rig.resize(1600, 900);
    expect(rig.camera.position.x).toBe(23);
    rig.showOverview(false);
    expect(rig.camera.position.z).toBeCloseTo(100);
    rig.frame(box(new Vector3(1, 0, 0), 0.1), { animate: false });
    const focused = rig.camera.position.clone();
    rig.resize(600, 600);
    expect(rig.camera.position).toEqual(focused);

    rig.setRecommendedView(view);
    rig.showOverview(false);
    expect(rig.camera.position.z).toBeCloseTo(100);
    rig.dispose();
  });

  it('returns to the recommended view, further away in a narrow view', () => {
    const { rig } = setup();
    rig.setRecommendedView({
      position: { x: 0, y: 5, z: 300 },
      target: { x: 0, y: 5, z: 0 },
      verticalFovDegrees: 55,
    });
    rig.showOverview(false);
    rig.update();
    expect(rig.camera.fov).toBe(55);
    expect(rig.camera.position.distanceTo(new Vector3(0, 5, 300))).toBeCloseTo(0);

    rig.resize(400, 800);
    rig.showOverview(false);
    rig.update();
    expect(rig.camera.position.distanceTo(new Vector3(0, 5, 600))).toBeCloseTo(0);
    rig.dispose();
  });
});
