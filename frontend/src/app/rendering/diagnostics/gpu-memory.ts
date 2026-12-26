import { BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBufferAttribute } from 'three';

/**
 * Bytes of all buffers that the meshes use. Shared buffers count once.
 * @param retained geometries that stay in memory although no mesh may draw them now
 */
export function bufferBytes(
  meshes: Iterable<InstancedMesh>,
  retained: Iterable<BufferGeometry> = [],
): number {
  const geometries = new Set<BufferGeometry>(retained);
  let bytes = 0;
  for (const mesh of meshes) {
    bytes += mesh.instanceMatrix.array.byteLength;
    geometries.add(mesh.geometry);
  }
  const buffers = new Set<ArrayLike<number> & ArrayBufferView>();
  for (const { attributes, index } of geometries) {
    const all: (BufferAttribute | InterleavedBufferAttribute)[] = Object.values(attributes);
    if (index) all.push(index);
    for (const attribute of all) buffers.add(attribute.array);
  }
  for (const { byteLength } of buffers) bytes += byteLength;
  return bytes;
}

const COLOR_BYTES = 4;
const DEPTH_BYTES = 4;

/** Estimates the drawing buffer: antialiased colour and depth, and the images shown on screen. */
export function drawingBufferBytes(width: number, height: number, samples: number): number {
  const antialiased = Math.max(samples, 1) * (COLOR_BYTES + DEPTH_BYTES);
  return width * height * (antialiased + 2 * COLOR_BYTES);
}
