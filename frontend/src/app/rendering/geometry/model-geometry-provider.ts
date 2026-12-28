import { Box3, BufferAttribute, BufferGeometry, Mesh, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  DetailLevel,
  GeometryDescriptor,
  GeometryProvider,
  ResolvedGeometry,
} from './geometry-provider';

/** Downloads a model with the current session. */
export type ModelSource = (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;

/** Only the application's own model endpoint. Scene data must not cause requests elsewhere. */
const MODEL_URL = /^\/api\/v1\/models\/[\w-]+$/;

/** Reads GLB files. The catalogue supplies the material, as for generated parts. */
export class ModelGeometryProvider implements GeometryProvider {
  private readonly loader = new GLTFLoader();

  constructor(private readonly download: ModelSource) {}

  supports({ type }: GeometryDescriptor): boolean {
    return type === 'MODEL_FILE';
  }

  async resolve(
    descriptor: GeometryDescriptor,
    _level?: DetailLevel,
    signal?: AbortSignal,
  ): Promise<ResolvedGeometry> {
    if (descriptor.type !== 'MODEL_FILE' || !MODEL_URL.test(descriptor.url)) {
      throw new Error('Unsupported model address');
    }
    signal?.throwIfAborted();
    const bytes = await this.download(descriptor.url, signal);
    signal?.throwIfAborted();
    const { scene } = await this.loader.parseAsync(bytes, '');
    scene.updateMatrixWorld(true);

    const geometries: BufferGeometry[] = [];
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const mesh = object as Mesh;
      // GLTFLoader uses flat shading when normals are absent. The combined mesh needs explicit
      // normals, so split shared vertices before computing one normal per triangle.
      const source = mesh.geometry;
      const flat = !source.hasAttribute('normal');
      const geometry = flat && source.index ? source.toNonIndexed() : source.clone();
      geometry.applyMatrix4(mesh.matrixWorld);
      if (mesh.matrixWorld.determinant() < 0) reverseWinding(geometry);
      if (flat) geometry.computeVertexNormals();
      geometries.push(geometry);
      mesh.geometry.dispose();
      for (const material of [mesh.material].flat()) {
        for (const value of Object.values(material)) {
          if (value instanceof Texture) value.dispose();
        }
        material.dispose();
      }
    });
    if (geometries.length === 0) throw new Error('The model contains no geometry');

    const bounds = new Box3();
    for (const geometry of geometries) {
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      if (geometry.boundingBox) bounds.union(geometry.boundingBox);
    }
    return {
      primitives: geometries.map((geometry) => ({ geometry, materialSlot: null })),
      bounds,
      attachments: [],
      dispose: () => {
        geometries.forEach((geometry) => {
          geometry.dispose();
        });
      },
    };
  }
}

/** A baked reflection reverses triangle order. Only change the private copy of each mesh. */
function reverseWinding(geometry: BufferGeometry): void {
  const index =
    geometry.index ??
    new BufferAttribute(
      Uint32Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i),
      1,
    );
  for (let i = 1; i < index.count; i += 3) {
    const second = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, second);
  }
  geometry.setIndex(index);
}
