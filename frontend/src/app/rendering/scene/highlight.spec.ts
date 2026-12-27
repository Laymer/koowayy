import { BoxGeometry, InstancedMesh, Matrix4 } from 'three';
import { Highlight } from './highlight';

describe('marking distant hardware', () => {
  for (const style of ['tint', 'coat'] as const) {
    it(`places the ${style} with the same instance transform and frees only its own buffer`, () => {
      const mark = new Highlight('#f2b33d', style);
      const geometry = new BoxGeometry(0.02, 0.02, 0.01);
      const dispose = vi.spyOn(geometry, 'dispose');
      const pose = new Matrix4().makeRotationZ(1.7).setPosition(-140.147, 2.4, -31.021);
      mark.show([geometry], pose);
      const mesh = mark.object.children[0];
      if (!(mesh instanceof InstancedMesh)) throw new Error('Missing instanced overlay');
      expect(mesh.count).toBe(1);
      expect(mesh.instanceMatrix.array).toEqual(new Float32Array(pose.elements));
      const release = vi.spyOn(mesh, 'dispose');
      mark.clear();
      expect(mark.object.children).toHaveLength(0);
      expect(release).toHaveBeenCalledOnce();
      expect(dispose).not.toHaveBeenCalled();
      mark.dispose();
      geometry.dispose();
    });
  }
});
