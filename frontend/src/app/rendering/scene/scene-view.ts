import { Box3, Group, InstancedMesh, Object3D, Raycaster } from 'three';
import { SceneAssembly } from '../../core/contracts/api';
import { ShadowCasters, ShadowGroup } from '../engine/lighting';
import { BoxMesh } from './box-mesh';
import { ChunkView } from './chunk-view';
import { Highlight } from './highlight';
import { InstanceBatch, ScenePart, ScreenSize } from './instance-batch';
import { pickClosest } from './picking';
import { ProxyLayer } from './proxy-layer';

export type SceneHit =
  | { readonly kind: 'part'; readonly id: string; readonly part: ScenePart }
  | { readonly kind: 'assembly'; readonly id: string; readonly assembly: SceneAssembly };

export interface HighlightColors {
  readonly hover: string;
  readonly selection: string;
}

/** Visible objects of one facility, and the mapping between them and their identities. */
export class SceneView {
  readonly shadowCasters = new ShadowCasters();
  private readonly objects = new Group();
  private readonly boxes = new BoxMesh();
  private readonly proxies = new Set<ProxyLayer>();
  private readonly chunks = new Set<ChunkView>();
  private failures = 0;
  private readonly batchByMesh = new Map<InstancedMesh, InstanceBatch>();
  private readonly proxiesByMesh = new Map<InstancedMesh, ProxyLayer>();
  private readonly positions = new Map<string, { batch: InstanceBatch; index: number }>();
  private readonly highlights: Readonly<Record<'hover' | 'selection', Highlight>>;

  constructor(parent: Object3D, colors: HighlightColors) {
    this.highlights = {
      hover: new Highlight(colors.hover, 'tint'),
      selection: new Highlight(colors.selection, 'coat'),
    };
    this.boxes.onBeforeShadow = this.shadowCasters.beforeShadow;
    this.objects.add(this.boxes);
    parent.add(this.objects, this.highlights.selection.object, this.highlights.hover.object);
  }

  get partCount(): number {
    return this.positions.size;
  }

  /** Shown parts whose geometry cannot be drawn. */
  get failedParts(): number {
    return this.failures;
  }

  /** Objects with every material that highlight() and outline() use. */
  get highlightSamples(): Object3D {
    const { hover, selection } = this.highlights;
    return new Group().add(...hover.samples, ...selection.samples);
  }

  addProxies(layer: ProxyLayer): void {
    this.proxies.add(layer);
    this.boxes.addLayer(layer);
    layer.trackShadows(this.shadowCasters.changes);
    for (const mesh of layer.meshes) this.proxiesByMesh.set(mesh, layer);
  }

  removeProxies(layer: ProxyLayer): void {
    this.proxies.delete(layer);
    this.boxes.removeLayer(layer);
    layer.trackShadows(null);
    for (const mesh of layer.meshes) this.proxiesByMesh.delete(mesh);
  }

  addChunks(chunks: readonly ChunkView[]): void {
    for (const chunk of chunks) {
      const { batches, proxies, object } = chunk;
      if (this.chunks.has(chunk)) continue;
      this.chunks.add(chunk);
      this.failures += chunk.failedParts;
      object.onBeforeShadow = this.shadowCasters.beforeShadow;
      this.objects.add(object);
      this.addProxies(proxies);
      let group: ShadowGroup | null = object.castShadow
        ? { bounds: new Box3(), batches: [] }
        : null;
      for (const batch of batches) {
        for (const mesh of batch.meshes) {
          this.batchByMesh.set(mesh, batch);
          if (!group || !mesh.castShadow) continue;
          if (!mesh.boundingBox) {
            // Without bounds for every caster, keep the full chunk in the shadow pass.
            this.shadowCasters.unbounded = true;
            group = null;
            continue;
          }
          group.bounds.union(mesh.boundingBox);
          group.batches.push({ mesh, bounds: mesh.boundingBox });
        }
        batch.parts.forEach(({ instance }, index) => {
          this.positions.set(instance.id, { batch, index });
        });
      }
      if (group && !group.bounds.isEmpty()) {
        this.shadowCasters.set(object, group);
        this.shadowCasters.changes.add(group.bounds);
      }
    }
  }

  /** The caller still owns the chunks and can add them again. */
  removeChunks(chunks: readonly ChunkView[]): void {
    for (const chunk of chunks) {
      const { batches, proxies } = chunk;
      if (!this.chunks.delete(chunk)) continue;
      this.failures -= chunk.failedParts;
      // Restore the inherited Three callback and release the scene's reference.
      Reflect.deleteProperty(chunk.object, 'onBeforeShadow');
      this.objects.remove(chunk.object);
      const group = this.shadowCasters.get(chunk.object);
      if (group) {
        this.shadowCasters.changes.add(group.bounds);
        this.shadowCasters.delete(chunk.object);
        chunk.object.castShadow = true;
        for (const { mesh } of group.batches) mesh.castShadow = true;
      } else if (chunk.object.castShadow) {
        this.shadowCasters.unbounded = true;
      }
      this.removeProxies(proxies);
      for (const batch of batches) {
        for (const mesh of batch.meshes) this.batchByMesh.delete(mesh);
        for (const { instance } of batch.parts) this.positions.delete(instance.id);
      }
    }
  }

  /** Adapts the geometry of small parts to their size on the screen. */
  updateDetail(screenSize: ScreenSize, chunks: Iterable<ChunkView> = this.chunks): void {
    for (const { batches } of chunks) {
      for (const batch of batches) batch.updateDetail(screenSize);
    }
  }

  /** Call before drawing. */
  beforeDrawing(): void {
    this.boxes.refresh();
  }

  /** Estimated graphics memory of the boxes. */
  get boxBytes(): number {
    return this.boxes.bytes;
  }

  /** Closest visible object on the ray. */
  pick(raycaster: Raycaster): SceneHit | null {
    const hit = pickClosest(raycaster, [...this.batchByMesh.keys(), ...this.proxiesByMesh.keys()]);
    if (!hit) return null;
    const { mesh, instanceId } = hit;
    const assembly = this.proxiesByMesh.get(mesh)?.assemblyAt(mesh, instanceId);
    if (assembly) return { kind: 'assembly', id: assembly.id, assembly };
    const part = this.batchByMesh.get(mesh)?.parts[instanceId];
    return part ? partHit(part) : null;
  }

  findPart(id: string): SceneHit | null {
    const position = this.positions.get(id);
    const part = position?.batch.parts[position.index];
    return part ? partHit(part) : null;
  }

  /** World bounds of a loaded object, or null if it is not loaded. */
  boundsOf(hit: SceneHit): Box3 | null {
    if (hit.kind === 'assembly') return this.findProxy(hit.id)?.bounds.clone() ?? null;
    const position = this.positions.get(hit.id);
    return position ? position.batch.boundsAt(position.index) : null;
  }

  highlight(kind: 'hover' | 'selection', hit: SceneHit | null): void {
    const highlight = this.highlights[kind];
    const position = hit?.kind === 'part' ? this.positions.get(hit.id) : undefined;
    const proxy = hit?.kind === 'assembly' ? this.findProxy(hit.id) : null;
    if (position) {
      const { batch, index } = position;
      highlight.show(batch.detailedGeometries, batch.matrixAt(index));
    } else if (proxy) {
      highlight.show([proxy.geometry], proxy.matrix);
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

  dispose(): void {
    this.highlights.hover.dispose();
    this.highlights.selection.dispose();
    this.boxes.dispose();
    this.shadowCasters.changes.clear();
    this.objects.removeFromParent();
  }

  private findProxy(assemblyId: string) {
    for (const layer of this.proxies) {
      const proxy = layer.find(assemblyId);
      if (proxy) return proxy;
    }
    return null;
  }
}

function partHit(part: ScenePart): SceneHit {
  return { kind: 'part', id: part.instance.id, part };
}
