import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { ChunkDescriptor, SceneManifest } from '../../core/contracts/api';
import { toError } from '../../shared/to-error';
import { toBox } from '../scene/bounds';
import { ChunkView, SceneResources } from '../scene/chunk-view';
import { ProxyLayer } from '../scene/proxy-layer';
import { SceneView } from '../scene/scene-view';
import { TaskPool } from './concurrency';
import { MAX_PARTS, SceneBudget } from './scene-budget';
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
  state: 'idle' | 'loading' | 'loaded' | 'failed' | 'blocked';
  /** Drawn now. Loaded groups that became too small are kept for a while without being drawn. */
  active: boolean;
  views: readonly ChunkView[];
  children: readonly ChunkGroup[];
  request: ChunkRequest | null;
  /** Last update in which the group was needed. */
  lastNeeded: number;
  priority: number;
}

export interface SceneStreamerOptions {
  readonly source: SceneSource;
  readonly view: SceneView;
  readonly resources: SceneResources;
  /** Parts kept in memory. Only groups that are not needed now are removed above this number. */
  readonly maxLoadedParts: number;
  /** Render targets, proxy table and other resources owned by the viewer. */
  readonly fixedBytes: () => number;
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
  private readonly progress = new Set<ChunkGroup>();
  private readonly resident = new Set<ChunkGroup>();
  private readonly budget = new SceneBudget();
  private parts = 0;
  private focus: Vector3 | null = null;
  private restricted = false;
  private fixedBytes = 0;
  private shadowChange = false;
  private failure: Error | null = null;
  private limitFailure: Error | null = null;

  constructor(private readonly options: SceneStreamerOptions) {}

  /** True while something that the current view needs is missing. */
  get busy(): boolean {
    return this.missing.size > 0;
  }

  /** Whether the last update added or removed a possible shadow caster. */
  get shadowsChanged(): boolean {
    return this.shadowChange;
  }

  /** Some lower-priority additive detail will refine closer to the camera. */
  get limited(): boolean {
    return this.restricted;
  }

  /** Prefer the selected region even before its parts arrive. */
  prioritize(bounds: Box3 | null): void {
    const point = bounds?.getCenter(new Vector3()) ?? null;
    if (point ? this.focus?.equals(point) : !this.focus) return;
    this.focus = point;
    if (this.restricted) this.visibility = null;
  }

  /** Why some needed chunks are missing. */
  get error(): Error | null {
    return this.failure ?? this.limitFailure;
  }

  get loadedParts(): number {
    return this.parts;
  }

  /** Includes queued and partially loaded siblings, even before a proxy is replaced. */
  get reserved() {
    return this.budget.reserved;
  }

  /** Completed groups, whether or not they are shown. */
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
    this.restricted = false;
    this.limitFailure = null;
    this.failure = null;
    this.visibility = null;
  }

  /** Allows failed groups to be requested again by the next update. */
  retry(): void {
    this.failure = null;
    this.resume(true);
  }

  /** A smaller render target can make room for blocked groups without retrying network errors. */
  private resume(retryRequests: boolean): void {
    this.visibility = null;
    this.limitFailure = null;
    for (const group of this.groups()) {
      if (group.state === 'blocked' || (retryRequests && group.state === 'failed'))
        group.state = 'idle';
    }
  }

  /** Adapts the scene to the camera. Returns whether the visible objects changed. */
  update(camera: PerspectiveCamera, viewportHeight: number): boolean {
    this.shadowChange = false;
    const fixed = this.options.fixedBytes();
    if (this.limitFailure && fixed < this.fixedBytes) this.resume(false);
    const previous = this.visibility;
    const visibility = previous?.matches(camera, viewportHeight)
      ? previous
      : new Visibility(camera, viewportHeight);
    const moved = previous !== visibility;
    if (moved) {
      this.visibility = visibility;
      this.restricted = false;
      this.updates++;
      for (const group of this.missing.keys()) {
        if (group.state === 'idle') this.release(group);
      }
      this.missing.clear();
    } else if (this.progress.size === 0 && fixed === this.fixedBytes) {
      return false;
    }
    this.fixedBytes = fixed;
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
        // A part closer to the centre or larger relative to its threshold takes priority.
        group.priority =
          (size / required) * (1 - 0.5 * visibility.distanceFromCenter(group.bounds));
        if (group.state === 'loaded' && !group.active) {
          this.activate(group);
          if (!moved) this.options.view.updateDetail(screenSize, group.views);
          changed = true;
        } else if (group.state === 'idle' || group.state === 'loading') {
          if (group.state === 'idle') {
            this.resident.add(group);
            this.budget.reserve(group.parts, group.chunks.length);
          }
          const selected = this.focus && group.bounds.containsPoint(this.focus);
          this.missing.set(group, selected ? Infinity : group.priority);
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
    else this.progress.forEach(visit);
    this.progress.clear();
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

      if (chunk.instances.length !== group.chunks[index]?.instanceCount) {
        throw new Error('The server returned a different number of scene parts.');
      }

      // Geometry resolution can outlive the camera position or even the entire scene.
      const view = await ChunkView.create(chunk, this.options.resources, signal);
      if (signal.aborted) {
        view.dispose();
        return;
      }
      request.views[index] = view;
      this.budget.stage(view);
      if (++request.completed < group.chunks.length) {
        // Keep a partial group private, but reclaim space if it outgrew its estimate.
        if (this.budget.exceeds(this.options.fixedBytes())) {
          this.progress.add(group);
          this.options.onProgress();
        }
        return;
      }
      group.children = request.views.flatMap(({ chunk, proxies }) =>
        groupChunks(chunk.children, proxies, group.depth + 1, chunk.chunk.geometricErrorM),
      );
      group.views = request.views;
      group.state = 'loaded';
      this.parts += group.parts;
      this.progress.add(group);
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

  private release(group: ChunkGroup): void {
    if (this.resident.delete(group)) {
      this.budget.release(group.parts, group.chunks.length, group.request?.views ?? group.views);
    }
  }

  private cancel(group: ChunkGroup): void {
    this.release(group);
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
    this.progress.delete(group);
    if (group.state === 'loaded') this.parts -= group.parts;
    if (group.active) this.deactivate(group);
    if (group.state === 'loading') this.cancel(group);
    else this.release(group);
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

  /** Drop unused groups first, oldest then deepest. Favour detail already in use at similar sizes. */
  private evict(): boolean {
    const fixed = this.fixedBytes;
    if (!this.budget.exceeds(fixed, this.options.maxLoadedParts)) return false;
    let changed = false;
    let blocked = false;
    const candidates = [...this.resident].map((group) => {
      const needed = group.lastNeeded === this.updates;
      // Replacement groups must remain atomic. Under pressure only additive children
      // can defer to their parent, and every new camera pose can refine them again.
      const additive =
        group.depth > 0 &&
        !group.proxy &&
        group.parts <= MAX_PARTS &&
        !group.children.some(({ proxy }) => proxy);
      const selected = this.focus && group.bounds.containsPoint(this.focus);
      const priority = group.priority / (group.active || group.request ? HYSTERESIS : 1);
      const rank = !needed ? 0 : !additive ? Infinity : selected ? Number.MAX_VALUE : priority;
      return { group, needed, additive, rank };
    });
    candidates.sort(
      (a, b) =>
        a.group.lastNeeded - b.group.lastNeeded ||
        a.rank - b.rank ||
        b.group.depth - a.group.depth ||
        a.group.priority - b.group.priority,
    );
    for (const { group, needed, additive } of candidates) {
      if (!this.resident.has(group)) continue;
      if (!this.budget.exceeds(fixed, needed ? undefined : this.options.maxLoadedParts)) break;
      const defer = additive && this.budget.reserved.parts > MAX_PARTS;
      changed ||= group.active;
      this.unload(group);
      if (!needed) continue;
      if (defer) {
        this.restricted = true;
      } else {
        group.state = 'blocked';
        blocked = true;
      }
    }
    // Even a proxy-only overview must fit once all evictable resources have gone.
    if (this.budget.exceeds(fixed) || blocked) {
      this.limitFailure ??= new Error('The current view exceeds the scene resource limits.');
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
    priority: 0,
  }));
}
