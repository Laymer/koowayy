import { Box3, BoxGeometry, Group, Matrix4, Mesh, Object3D, Raycaster, Vector3 } from 'three';
import { SceneAssembly, SceneManifest } from '../../core/contracts/api';
import { Coordinates } from '../geometry/transforms';
import { ChunkView, materialDescriptor, SceneResources } from './chunk-view';
import { Highlight } from './highlight';
import { InstanceBatch, ScenePart } from './instance-batch';

export type SceneHit =
  | { readonly kind: 'part'; readonly id: string; readonly part: ScenePart }
  | { readonly kind: 'assembly'; readonly id: string; readonly assembly: SceneAssembly };

interface Proxy {
  readonly assembly: SceneAssembly;
  readonly bounds: Box3;
  readonly mesh: Mesh;
  readonly release: () => void;
}

export interface HighlightColors {
  readonly hover: string;
  readonly selection: string;
}

/** Visible objects of one facility, and the mapping between them and their identities. */
export class SceneView {
  private readonly objects = new Group();
  private readonly proxies = new Map<string, Proxy>();
  private readonly chunks = new Set<ChunkView>();
  private readonly batchByMesh = new Map<Object3D, InstanceBatch>();
  private readonly proxyByMesh = new Map<Object3D, Proxy>();
  private readonly positions = new Map<string, { batch: InstanceBatch; index: number }>();
  private readonly highlights: Readonly<Record<'hover' | 'selection', Highlight>>;

  constructor(
    parent: Object3D,
    private readonly resources: SceneResources,
    colors: HighlightColors,
  ) {
    this.highlights = {
      hover: new Highlight(colors.hover, 0.45),
      selection: new Highlight(colors.selection, 0.6),
    };
    parent.add(this.objects, this.highlights.selection.object, this.highlights.hover.object);
  }

  get partCount(): number {
    return this.positions.size;
  }

  /** Shows a simple box for each assembly until its parts are loaded. */
  showProxies({ proxies, rootAssemblies, materials }: SceneManifest): void {
    for (const { assemblyId, materialId, bounds } of proxies) {
      const assembly = rootAssemblies.find(({ id }) => id === assemblyId);
      if (!assembly) continue;
      const box = toBox(bounds);
      const size = box.getSize(new Vector3());
      const geometry = new BoxGeometry(size.x, size.y, size.z);
      const material = this.resources.materials.acquire(
        materialDescriptor(materials.find(({ id }) => id === materialId)),
      );
      const mesh = new Mesh(geometry, material.value);
      box.getCenter(mesh.position);
      mesh.updateMatrixWorld(); // Picking can happen before the next frame is drawn.
      const proxy = {
        assembly,
        bounds: box,
        mesh,
        release: () => {
          mesh.removeFromParent();
          geometry.dispose();
          material.release();
        },
      };
      this.objects.add(mesh);
      this.proxies.set(assemblyId, proxy);
      this.proxyByMesh.set(mesh, proxy);
    }
  }

  /** Adds complete chunks and removes the box they replace, both before the next frame. */
  activate(chunks: readonly ChunkView[], replacedAssemblyId: string): void {
    this.removeProxy(replacedAssemblyId);
    for (const chunk of chunks) {
      this.chunks.add(chunk);
      for (const batch of chunk.batches) {
        for (const mesh of batch.meshes) {
          this.objects.add(mesh);
          this.batchByMesh.set(mesh, batch);
        }
        batch.parts.forEach(({ instance }, index) => {
          this.positions.set(instance.id, { batch, index });
        });
      }
    }
  }

  removeProxies(): void {
    for (const assemblyId of [...this.proxies.keys()]) this.removeProxy(assemblyId);
  }

  /** Closest visible object on the ray. */
  pick(raycaster: Raycaster): SceneHit | null {
    for (const { object, instanceId } of raycaster.intersectObjects(this.objects.children, false)) {
      const proxy = this.proxyByMesh.get(object);
      if (proxy) return assemblyHit(proxy.assembly);
      const part =
        instanceId === undefined ? undefined : this.batchByMesh.get(object)?.parts[instanceId];
      if (part) return partHit(part);
    }
    return null;
  }

  findPart(id: string): SceneHit | null {
    const position = this.positions.get(id);
    const part = position?.batch.parts[position.index];
    return part ? partHit(part) : null;
  }

  /** World bounds of a loaded object, or null if it is not loaded. */
  boundsOf(hit: SceneHit): Box3 | null {
    if (hit.kind === 'assembly') return this.proxies.get(hit.id)?.bounds.clone() ?? null;
    const position = this.positions.get(hit.id);
    return position ? position.batch.boundsAt(position.index) : null;
  }

  highlight(kind: 'hover' | 'selection', hit: SceneHit | null): void {
    const highlight = this.highlights[kind];
    const position = hit?.kind === 'part' ? this.positions.get(hit.id) : undefined;
    const proxy = hit?.kind === 'assembly' ? this.proxies.get(hit.id) : undefined;
    if (position) {
      const { batch, index } = position;
      highlight.show(
        batch.meshes.map(({ geometry }) => geometry),
        batch.matrixAt(index),
      );
    } else if (proxy) {
      highlight.show([proxy.mesh.geometry], new Matrix4().setPosition(proxy.mesh.position));
    } else {
      highlight.clear();
    }
  }

  outline(kind: 'hover' | 'selection', bounds: Box3): void {
    this.highlights[kind].showOutline(bounds);
  }

  /** Loaded parts that belong directly to an assembly. */
  partsOf(assemblyId: string): ScenePart[] {
    const parts: ScenePart[] = [];
    for (const { batch, index } of this.positions.values()) {
      const part = batch.parts[index];
      if (part?.instance.parentAssemblyId === assemblyId) parts.push(part);
    }
    return parts.sort((a, b) =>
      a.instance.instanceCode.localeCompare(b.instance.instanceCode, 'en', { numeric: true }),
    );
  }

  /** Removes the whole facility and releases its resources. */
  clear(): void {
    this.highlights.hover.clear();
    this.highlights.selection.clear();
    this.removeProxies();
    this.chunks.forEach((chunk) => {
      chunk.dispose();
    });
    this.chunks.clear();
    this.batchByMesh.clear();
    this.positions.clear();
  }

  dispose(): void {
    this.clear();
    this.highlights.hover.dispose();
    this.highlights.selection.dispose();
    this.objects.removeFromParent();
  }

  private removeProxy(assemblyId: string): void {
    const proxy = this.proxies.get(assemblyId);
    if (!proxy) return;
    proxy.release();
    this.proxies.delete(assemblyId);
    this.proxyByMesh.delete(proxy.mesh);
  }
}

function partHit(part: ScenePart): SceneHit {
  return { kind: 'part', id: part.instance.id, part };
}

function assemblyHit(assembly: SceneAssembly): SceneHit {
  return { kind: 'assembly', id: assembly.id, assembly };
}

export function toBox({ min, max }: { min: Coordinates; max: Coordinates }): Box3 {
  return new Box3(new Vector3(min.x, min.y, min.z), new Vector3(max.x, max.y, max.z));
}
