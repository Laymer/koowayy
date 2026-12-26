import { Box3, InstancedMesh, Material as ThreeMaterial, Matrix4 } from 'three';
import { Definition, SceneAssembly, SceneInstance } from '../../core/contracts/api';
import { ResolvedGeometry } from '../geometry/geometry-provider';
import { Lease } from '../lease-cache';

/** Everything the interface shows about one physical part, without another request. */
export interface ScenePart {
  readonly instance: Omit<SceneInstance, 'worldMatrix'>;
  readonly definition: Definition;
  readonly assembly: Pick<SceneAssembly, 'id' | 'code' | 'name'> | null;
}

/** Draws all parts of one definition in one chunk. Instance indexes equal positions in `parts`. */
export class InstanceBatch {
  /** One mesh per geometry primitive. All of them use the same instance indexes. */
  readonly meshes: readonly InstancedMesh[];

  constructor(
    readonly parts: readonly ScenePart[],
    worldMatrices: readonly (readonly number[])[],
    private readonly geometry: Lease<ResolvedGeometry>,
    private readonly material: Lease<ThreeMaterial>,
    castShadow: boolean,
  ) {
    const matrices = worldMatrices.map((elements) => new Matrix4().fromArray(elements));
    this.meshes = geometry.value.primitives.map((primitive) => {
      const mesh = new InstancedMesh(primitive.geometry, material.value, parts.length);
      matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
      });
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      return mesh;
    });
  }

  matrixAt(index: number): Matrix4 {
    const matrix = new Matrix4();
    this.meshes[0]?.getMatrixAt(index, matrix);
    return matrix;
  }

  /** World bounds of one part. */
  boundsAt(index: number): Box3 {
    return this.geometry.value.bounds.clone().applyMatrix4(this.matrixAt(index));
  }

  dispose(): void {
    this.meshes.forEach((mesh) => {
      mesh.removeFromParent();
      mesh.dispose();
    });
    this.geometry.release();
    this.material.release();
  }
}
