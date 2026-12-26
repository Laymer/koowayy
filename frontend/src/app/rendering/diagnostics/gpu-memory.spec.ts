import { BufferGeometry, Float32BufferAttribute, InstancedMesh, MeshBasicMaterial } from 'three';
import { bufferBytes, drawingBufferBytes } from './gpu-memory';

describe('GPU memory', () => {
  it('counts shared geometry once and instances for every mesh', () => {
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    triangle.setIndex([0, 1, 2]);
    const material = new MeshBasicMaterial();
    const meshes = [
      new InstancedMesh(triangle, material, 2),
      new InstancedMesh(triangle, material, 3),
    ];
    const vertices = 9 * 4;
    const index = 3 * 2;
    const matrices = 5 * 16 * 4;
    expect(bufferBytes(meshes)).toBe(vertices + index + matrices);
    expect(bufferBytes([])).toBe(0);
  });

  it('includes antialiasing in the drawing buffer', () => {
    expect(drawingBufferBytes(100, 10, 0)).toBe(1000 * 16);
    expect(drawingBufferBytes(100, 10, 4)).toBe(1000 * 40);
  });
});
