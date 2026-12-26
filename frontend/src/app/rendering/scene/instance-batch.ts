import {
  Box3,
  BufferGeometry,
  InstancedMesh,
  Material as ThreeMaterial,
  Matrix4,
  Vector3,
} from 'three';
import { Definition, SceneAssembly, SceneInstance } from '../../core/contracts/api';
import { ResolvedGeometry } from '../geometry/geometry-provider';
import { Lease } from '../lease-cache';

/** Everything the interface shows about one physical part, without another request. */
export interface ScenePart {
  readonly instance: Omit<SceneInstance, 'worldMatrix'>;
  readonly definition: Definition;
  readonly assembly: Pick<SceneAssembly, 'id' | 'code' | 'name'> | null;
}

/** Size on the screen, in CSS pixels, of something with this size at the nearest point of a box. */
export type ScreenSize = (sizeM: number, bounds: Box3) => number;

/** From this size on the screen, the threads of a bolt can be seen. */
const FULL_DETAIL_SIZE = 60;
const HYSTERESIS = 0.8;

/** Draws all parts of one definition in one chunk. Instance indexes equal positions in `parts`. */
export class InstanceBatch {
  /** One mesh per geometry primitive. All of them use the same instance indexes. */
  readonly meshes: readonly InstancedMesh[];
  /** Bounds of the origins of all parts. Set only if there is a simpler geometry. */
  private readonly origins: readonly Box3[];
  private readonly sizeM: number;
  private detailed: boolean;

  /** @param simpler drawn while all parts are small on the screen, with the same primitives */
  constructor(
    readonly parts: readonly ScenePart[],
    worldMatrices: readonly (readonly number[])[],
    private readonly geometry: Lease<ResolvedGeometry>,
    private readonly material: Lease<ThreeMaterial>,
    castShadow: boolean,
    private readonly simpler: Lease<ResolvedGeometry> | null = null,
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
    this.sizeM = Math.max(...geometry.value.bounds.getSize(new Vector3()).toArray());
    this.origins = simpler
      ? matrices.map((matrix) => {
          const origin = new Vector3().setFromMatrixPosition(matrix);
          return new Box3(origin, origin);
        })
      : [];
    this.detailed = simpler === null;
    this.showGeometry();
  }

  /** Geometry with all details, also while a simpler one is drawn. */
  get detailedGeometries(): readonly BufferGeometry[] {
    return this.geometry.value.primitives.map(({ geometry }) => geometry);
  }

  /** Every geometry that stays in memory with this batch, whether or not it is drawn now. */
  get retainedGeometries(): readonly BufferGeometry[] {
    const simpler = this.simpler?.value.primitives.map(({ geometry }) => geometry) ?? [];
    return [...this.detailedGeometries, ...simpler];
  }

  /** Draws all details only if at least one part is large enough on the screen to show them. */
  updateDetail(screenSize: ScreenSize): void {
    const [mesh] = this.meshes;
    if (!this.simpler || !mesh?.boundingBox) return;
    const required = FULL_DETAIL_SIZE * (this.detailed ? HYSTERESIS : 1);
    const isLarge = (bounds: Box3) => screenSize(this.sizeM, bounds) >= required;
    // The bounds of all parts are never further away than the nearest part.
    const detailed = isLarge(mesh.boundingBox) && this.origins.some(isLarge);
    if (detailed === this.detailed) return;
    this.detailed = detailed;
    this.showGeometry();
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
    this.simpler?.release();
    this.material.release();
  }

  private showGeometry(): void {
    const { primitives } = (this.detailed ? null : this.simpler)?.value ?? this.geometry.value;
    this.meshes.forEach((mesh, i) => {
      const primitive = primitives[i];
      if (primitive) mesh.geometry = primitive.geometry;
    });
  }
}
