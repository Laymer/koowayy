import { Euler, MathUtils, Matrix4, REVISION, Vector3 } from 'three';

describe('Three.js baseline', () => {
  it('uses the pinned revision', () => {
    expect(REVISION).toBe('188');
  });

  it('is right-handed and Y-up for degree-based rotations (plan section 7.7)', () => {
    const quarterTurnAboutY = new Matrix4().makeRotationFromEuler(
      new Euler(0, MathUtils.degToRad(90), 0, 'XYZ'),
    );
    const point = new Vector3(1, 0, 0).applyMatrix4(quarterTurnAboutY);

    expect(point.x).toBeCloseTo(0);
    expect(point.y).toBeCloseTo(0);
    expect(point.z).toBeCloseTo(-1);
  });
});
