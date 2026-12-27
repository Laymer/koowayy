import { Box3, BoxGeometry, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { Material, SceneAssembly, SceneProxy } from '../../core/contracts/api';
import { Lease } from '../lease-cache';
import { MaterialRegistry, materialDescriptor } from '../materials/material-registry';
import { toBox } from './bounds';
import { SurfaceMesh } from './combined-mesh';

interface Proxy {
  readonly assembly: SceneAssembly;
  readonly bounds: Box3;
  readonly matrix: Matrix4;
}

interface Batch {
  readonly mesh: SurfaceMesh;
  readonly proxies: readonly Proxy[];
  /** The proxies that are drawn now, in the order of their instance indexes. */
  shown: readonly Proxy[];
  readonly material: Lease<unknown>;
}

/**
 * Simple boxes for the assemblies of one manifest or chunk. Each can be hidden by itself. A `BoxMesh`
 * draws the boxes of all layers.
 */
export class ProxyLayer {
  /** Called after a box was shown or hidden. */
  onChange: (() => void) | null = null;
  private shadowChanges: Set<Box3> | null = null;
  private readonly geometry = new BoxGeometry();
  private readonly batches: readonly Batch[];
  private readonly byAssembly = new Map<string, Proxy>();
  private readonly hidden = new Set<string>();

  constructor(
    content: {
      readonly proxies: readonly SceneProxy[];
      readonly assemblies: readonly SceneAssembly[];
      readonly materials: readonly Material[];
    },
    registry: MaterialRegistry,
  ) {
    const assemblies = new Map(content.assemblies.map((assembly) => [assembly.id, assembly]));
    const byMaterial = new Map<string, Proxy[]>();
    for (const { assemblyId, materialId, bounds } of content.proxies) {
      const assembly = assemblies.get(assemblyId);
      if (!assembly) continue;
      const box = toBox(bounds);
      const proxy = {
        assembly,
        bounds: box,
        matrix: new Matrix4().compose(
          box.getCenter(new Vector3()),
          new Quaternion(),
          box.getSize(new Vector3()),
        ),
      };
      this.byAssembly.set(assemblyId, proxy);
      const group = byMaterial.get(materialId);
      if (group) group.push(proxy);
      else byMaterial.set(materialId, [proxy]);
    }
    this.batches = Array.from(byMaterial, ([materialId, proxies]) => {
      const material = registry.acquire(
        materialDescriptor(content.materials.find(({ id }) => id === materialId)),
      );
      const mesh = new InstancedMesh(this.geometry, material.value, proxies.length);
      mesh.castShadow = true;
      const batch: Batch = { mesh, proxies, shown: [], material };
      this.refresh(batch);
      return batch;
    });
  }

  get meshes(): readonly SurfaceMesh[] {
    return this.batches.map(({ mesh }) => mesh);
  }

  has(assemblyId: string): boolean {
    return this.byAssembly.has(assemblyId);
  }

  /** Include all visible boxes on both attachment and removal, then only toggled boxes. */
  trackShadows(changes: Set<Box3> | null): void {
    const affected = changes ?? this.shadowChanges;
    for (const { shown } of this.batches) {
      for (const { bounds } of shown) affected?.add(bounds);
    }
    this.shadowChanges = changes;
  }

  setVisible(assemblyId: string, visible: boolean): void {
    const proxy = this.byAssembly.get(assemblyId);
    if (!proxy || this.hidden.has(assemblyId) !== visible) return;
    if (visible) this.hidden.delete(assemblyId);
    else this.hidden.add(assemblyId);
    const batch = this.batches.find(({ proxies }) => proxies.includes(proxy));
    if (!batch) return;
    this.refresh(batch);
    this.shadowChanges?.add(proxy.bounds);
    this.onChange?.();
  }

  assemblyAt(mesh: Object3D, index: number): SceneAssembly | null {
    return this.batches.find((batch) => batch.mesh === mesh)?.shown[index]?.assembly ?? null;
  }

  /** Bounds and drawable shape of a proxy that is shown now. */
  find(assemblyId: string): { bounds: Box3; matrix: Matrix4; geometry: BoxGeometry } | null {
    const proxy = this.byAssembly.get(assemblyId);
    if (!proxy || this.hidden.has(assemblyId)) return null;
    return { bounds: proxy.bounds, matrix: proxy.matrix, geometry: this.geometry };
  }

  dispose(): void {
    this.batches.forEach(({ material }) => {
      material.release();
    });
    this.geometry.dispose();
  }

  /** Moves the shown boxes to the front, so that hidden ones are neither drawn nor picked. */
  private refresh(batch: Batch): void {
    const { mesh, proxies } = batch;
    batch.shown = proxies.filter(({ assembly }) => !this.hidden.has(assembly.id));
    batch.shown.forEach(({ matrix }, index) => {
      mesh.setMatrixAt(index, matrix);
    });
    mesh.count = batch.shown.length;
    mesh.visible = mesh.count > 0;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }
}
