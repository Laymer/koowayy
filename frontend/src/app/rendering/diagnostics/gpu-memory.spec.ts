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

  it('counts each buffer of retained geometries once, also if no mesh draws them', () => {
    const position = new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3);
    const drawn = new BufferGeometry().setAttribute('position', position);
    const retained = new BufferGeometry()
      .setAttribute('position', position)
      .setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    const mesh = new InstancedMesh(drawn, new MeshBasicMaterial(), 1);
    const attribute = 9 * 4;
    const matrix = 16 * 4;
    expect(bufferBytes([mesh])).toBe(attribute + matrix);
    expect(bufferBytes([mesh], [drawn, retained, retained])).toBe(2 * attribute + matrix);
  });

  it('includes antialiasing in the drawing buffer', () => {
    expect(drawingBufferBytes(100, 10, 0)).toBe(1000 * 16);
    expect(drawingBufferBytes(100, 10, 4)).toBe(1000 * 40);
  });
});
