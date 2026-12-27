import { Box3, PerspectiveCamera } from 'three';
import { ChunkDescriptor, SceneManifest } from '../../core/contracts/api';
import { toError } from '../../shared/to-error';
import { toBox } from '../scene/bounds';
import { ChunkView, SceneResources } from '../scene/chunk-view';
import { ProxyLayer } from '../scene/proxy-layer';
import { SceneView } from '../scene/scene-view';
import { TaskPool } from './concurrency';
import { SceneSource, StaleSceneError } from './scene-source';
import { Visibility } from './visibility';

const MAX_CONCURRENT_REQUESTS = 4;
/** Projected sizes in CSS pixels from which a group is loaded (plan section 9.4). */
const ROOT_DIAMETER = 120;
const NESTED_DIAMETER = 180;
const DETAIL_SIZE = 8;
/** A loaded group stays until it is 20 % smaller than the size that loaded it. */
const HYSTERESIS = 0.8;
/** Requests continue while the group is only slightly outside the view. */
const CANCEL_MARGIN = 0.25;

/** Siblings can finish out of order. Keep the results private until the whole group is ready. */
class ChunkRequest extends AbortController {
  completed = 0;
  readonly views: ChunkView[] = [];

  constructor(readonly remaining: IterableIterator<[number, ChunkDescriptor]>) {
    super();
  }

  override abort(): void {
    super.abort();
    this.views.forEach((view) => {
      view.dispose();
    });
    this.views.length = 0;
  }
}

/** Chunks that together replace one proxy, or that together add small parts to their parent. */
interface ChunkGroup {
  readonly chunks: readonly ChunkDescriptor[];
  readonly bounds: Box3;
  readonly parts: number;
  readonly depth: number;
  /** Size of the missing detail, for a group without a proxy. */
  readonly detailM: number;
  readonly proxy: { readonly layer: ProxyLayer; readonly assemblyId: string } | null;
  state: 'idle' | 'loading' | 'loaded' | 'failed';
  /** Drawn now. Loaded groups that became too small are kept for a while without being drawn. */
  active: boolean;
  views: readonly ChunkView[];
  children: readonly ChunkGroup[];
  request: ChunkRequest | null;
  /** Last update in which the group was needed. */
  lastNeeded: number;
}

export interface SceneStreamerOptions {
  readonly source: SceneSource;
  readonly view: SceneView;
  readonly resources: SceneResources;
  /** Parts kept in memory. Only groups that are not needed now are removed above this number. */
  readonly maxLoadedParts: number;
  /** A request ended, so update() can now show or request more. */
  readonly onProgress: () => void;
}

/**
 * Loads and shows the chunks that the camera needs. See issue #22 for the meaning of chunks,
 * children and proxies. A proxy stays visible until everything that replaces it is ready.
 */
export class SceneStreamer {
  private readonly requests = new TaskPool(MAX_CONCURRENT_REQUESTS);
  private plantId = '';
  private revision = 0;
  private layer: ProxyLayer | null = null;
  private roots: readonly ChunkGroup[] = [];
  /** Root assemblies without a chunk. Their parts are in the chunks of other root assemblies. */
  private shared: readonly string[] = [];
  private updates = 0;
  private visibility: Visibility | null = null;
  private readonly missing = new Map<ChunkGroup, number>();
  private readonly finished = new Set<ChunkGroup>();
  private parts = 0;
  private shadowChange = false;
  private failure: Error | null = null;

  constructor(private readonly options: SceneStreamerOptions) {}

  /** True while something that the current view needs is missing. */
  get busy(): boolean {
    return this.missing.size > 0;
  }

  /** Whether the last update added or removed a possible shadow caster. */
  get shadowsChanged(): boolean {
    return this.shadowChange;
  }

  /** Why some needed chunks are missing. */
  get error(): Error | null {
    return this.failure;
  }

  get loadedParts(): number {
    return this.parts;
  }

  /** Everything in memory, whether or not it is shown. */
  get loadedChunks(): readonly ChunkView[] {
    return this.groups().flatMap(({ views }) => views);
  }

  open(manifest: SceneManifest): void {
    this.close();
    this.plantId = manifest.plantId;
    this.revision = manifest.sceneRevision;
    this.layer = new ProxyLayer(
      { ...manifest, assemblies: manifest.rootAssemblies },
      this.options.resources.materials,
    );
    this.options.view.addProxies(this.layer);
    this.roots = groupChunks(manifest.rootChunks, this.layer, 0, 0);
    const withChunk = new Set(manifest.rootChunks.map(({ assemblyId }) => assemblyId));
    this.shared = manifest.proxies
      .map(({ assemblyId }) => assemblyId)
      .filter((assemblyId) => !withChunk.has(assemblyId));
  }

  close(): void {
    this.requests.replace([]);
    for (const group of this.roots) this.unload(group);
    this.roots = [];
    if (this.layer) {
      this.options.view.removeProxies(this.layer);
      this.layer.dispose();
    }
    this.layer = null;
    this.failure = null;
    this.visibility = null;
  }

  /** Allows failed groups to be requested again by the next update. */
  retry(): void {
    this.visibility = null;
    this.failure = null;
    for (const group of this.groups()) {
      if (group.state === 'failed') group.state = 'idle';
    }
  }

  /** Adapts the scene to the camera. Returns whether the visible objects changed. */
  update(camera: PerspectiveCamera, viewportHeight: number): boolean {
    this.shadowChange = false;
    const previous = this.visibility;
    const visibility = previous?.matches(camera, viewportHeight)
      ? previous
      : new Visibility(camera, viewportHeight);
    const moved = previous !== visibility;
    if (moved) {
      this.visibility = visibility;
      this.updates++;
      this.missing.clear();
    } else if (this.finished.size === 0) {
      return false;
    }
    const screenSize = (sizeM: number, bounds: Box3) => visibility.projectedDetail(sizeM, bounds);
    let schedule = moved;
    let changed = false;

    const visit = (group: ChunkGroup): void => {
      const root = group.depth === 0;
      const size = group.proxy
        ? visibility.projectedDiameter(group.bounds)
        : visibility.projectedDetail(group.detailM, group.bounds);
      // A root group without a proxy has no other representation, so any size is large enough.
      const required = group.proxy ? (root ? ROOT_DIAMETER : NESTED_DIAMETER) : DETAIL_SIZE;
      const keep = group.active || group.state === 'loading';
      const large = (root && !group.proxy) || size >= required * (keep ? HYSTERESIS : 1);
      const inView = visibility.isInView(
        group.bounds,
        group.state === 'loading' ? CANCEL_MARGIN : 0,
      );
      if (large && inView) {
        group.lastNeeded = this.updates;
        if (group.state === 'loaded' && !group.active) {
          this.activate(group);
          if (!moved) this.options.view.updateDetail(screenSize, group.views);
          changed = true;
        } else if (group.state === 'idle' || group.state === 'loading') {
          // Compare both kinds of groups by how far they exceed the size that they need.
          const priority =
            (size / required) * (1 - 0.5 * visibility.distanceFromCenter(group.bounds));
          this.missing.set(group, priority);
          schedule = true;
        }
      } else {
        // A request can finish just outside the view in the cancellation margin.
        if (group.lastNeeded === this.updates) group.lastNeeded--;
        if (group.state === 'loading') this.cancel(group);
        if (group.active && !large) {
          this.deactivate(group);
          changed = true;
        }
      }
      if (group.active) group.children.forEach(visit);
    };
    // Newly loaded subtrees have no effect on other groups' visibility or priorities.
    if (moved) this.roots.forEach(visit);
    else this.finished.forEach(visit);
    this.finished.clear();
    const evicted = this.evict();
    if (this.shared.length > 0) {
      const complete = this.roots.length > 0 && this.roots.every(({ active }) => active);
      for (const assemblyId of this.shared) this.layer?.setVisible(assemblyId, !complete);
    }

    if (schedule) {
      const ordered = [...this.missing].sort((a, b) => b[1] - a[1]);
      this.requests.replace(this.tasks(ordered));
    }
    if (moved) this.options.view.updateDetail(screenSize);
    return evicted || changed;
  }

  /** A camera update replaces this iterator. Each group retains its own position. */
  private *tasks(missing: [ChunkGroup, number][]): Generator<() => Promise<void>> {
    for (const [group] of missing) {
      // Evicting a parent can also detach a queued child inside the cancellation margin.
      if (!this.missing.has(group)) continue;
      const request = (group.request ??= new ChunkRequest(group.chunks.entries()));
      group.state = 'loading';
      for (const [index, { id }] of request.remaining) {
        if (request.signal.aborted) break;
        yield () => this.load(group, request, id, index);
      }
    }
  }

  private async load(
    group: ChunkGroup,
    request: ChunkRequest,
    id: string,
    index: number,
  ): Promise<void> {
    const { signal } = request;
    try {
      const chunk = await this.options.source.chunk(id, this.revision, signal);
      signal.throwIfAborted();
      if (chunk.sceneRevision !== this.revision) throw new StaleSceneError();
      if (chunk.plantId !== this.plantId || chunk.chunk.id !== id) {
        throw new Error('The server returned a different scene chunk.');
      }

      // Geometry resolution can outlive the camera position or even the entire scene.
      const view = await ChunkView.create(chunk, this.options.resources, signal);
      if (signal.aborted) {
        view.dispose();
        return;
      }
      request.views[index] = view;
      if (++request.completed < group.chunks.length) return;
      group.children = request.views.flatMap(({ chunk, proxies }) =>
        groupChunks(chunk.children, proxies, group.depth + 1, chunk.chunk.geometricErrorM),
      );
      group.views = request.views;
      group.state = 'loaded';
      this.parts += group.parts;
      this.finished.add(group);
      group.request = null;
    } catch (error) {
      // Cancellation may already have been followed by a fresh request for this same group.
      if (signal.aborted) return;
      this.cancel(group);
      group.state = 'failed';
      if (error instanceof StaleSceneError || !this.failure) this.failure = toError(error);
    }
    this.missing.delete(group);
    this.options.onProgress();
  }

  private cancel(group: ChunkGroup): void {
    group.request?.abort();
    group.request = null;
    group.state = 'idle';
  }

  /**
   * Only additive L4 detail can change without affecting the shadow map. Root
   * transitions may also toggle shared boxes, even when the group has no proxy.
   */
  private checkShadows(group: ChunkGroup): void {
    if (
      group.depth === 0 ||
      group.proxy ||
      group.views.some(
        ({ chunk, object, proxies }) =>
          chunk.chunk.level !== 'L4' || object.castShadow || proxies.meshes.length > 0,
      )
    ) {
      this.shadowChange = true;
    }
  }

  private activate(group: ChunkGroup): void {
    this.checkShadows(group);
    group.active = true;
    this.options.view.addChunks(group.views);
    group.proxy?.layer.setVisible(group.proxy.assemblyId, false);
  }

  private deactivate(group: ChunkGroup): void {
    this.checkShadows(group);
    for (const child of group.children) {
      if (child.state === 'loading') this.cancel(child);
      if (child.active) this.deactivate(child);
    }
    group.active = false;
    this.options.view.removeChunks(group.views);
    group.proxy?.layer.setVisible(group.proxy.assemblyId, true);
  }

  /** Releases everything below and including the group. */
  private unload(group: ChunkGroup): void {
    this.missing.delete(group);
    this.finished.delete(group);
    if (group.state === 'loaded') this.parts -= group.parts;
    if (group.active) this.deactivate(group);
    if (group.state === 'loading') this.cancel(group);
    group.children.forEach((child) => {
      this.unload(child);
    });
    group.views.forEach((view) => {
      view.dispose();
    });
    group.views = [];
    group.children = [];
    group.lastNeeded = 0;
    group.state = 'idle';
  }

  /** Removes the groups that were not needed for the longest time, the most detailed first. */
  private evict(): boolean {
    if (this.parts <= this.options.maxLoadedParts) return false;
    let changed = false;
    const candidates = this.groups()
      .filter(({ state, lastNeeded }) => state === 'loaded' && lastNeeded < this.updates)
      .sort((a, b) => a.lastNeeded - b.lastNeeded || b.depth - a.depth);
    for (const group of candidates) {
      if (this.parts <= this.options.maxLoadedParts) break;
      changed ||= group.active;
      this.unload(group);
    }
    return changed;
  }

  private groups(): ChunkGroup[] {
    return this.roots.flatMap(descendants);
  }
}

function descendants(group: ChunkGroup): ChunkGroup[] {
  return [group, ...group.children.flatMap(descendants)];
}

function groupChunks(
  chunks: readonly ChunkDescriptor[],
  layer: ProxyLayer,
  depth: number,
  detailM: number,
): ChunkGroup[] {
  const byAssembly = new Map<string, ChunkDescriptor[]>();
  for (const chunk of chunks) {
    const siblings = byAssembly.get(chunk.assemblyId);
    if (siblings) siblings.push(chunk);
    else byAssembly.set(chunk.assemblyId, [chunk]);
  }
  return Array.from(byAssembly, ([assemblyId, siblings]) => ({
    chunks: siblings,
    bounds: siblings.reduce((box, { bounds }) => box.union(toBox(bounds)), new Box3()),
    parts: siblings.reduce((sum, { instanceCount }) => sum + instanceCount, 0),
    depth,
    detailM,
    proxy: layer.has(assemblyId) ? { layer, assemblyId } : null,
    state: 'idle',
    active: false,
    views: [],
    children: [],
    request: null,
    lastNeeded: 0,
  }));
}
