import { Box3, PerspectiveCamera } from 'three';
import { ChunkDescriptor, SceneManifest } from '../../core/contracts/api';
import { toError } from '../../shared/to-error';
import { toBox } from '../scene/bounds';
import { ChunkView, SceneResources } from '../scene/chunk-view';
import { ProxyLayer } from '../scene/proxy-layer';
import { SceneView } from '../scene/scene-view';
import { limitConcurrency } from './concurrency';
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
  request: AbortController | null;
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
  private readonly limit = limitConcurrency(MAX_CONCURRENT_REQUESTS);
  private revision = 0;
  private layer: ProxyLayer | null = null;
  private roots: readonly ChunkGroup[] = [];
  /** Root assemblies without a chunk. Their parts are in the chunks of other root assemblies. */
  private shared: readonly string[] = [];
  private updates = 0;
  private openRequests = 0;
  private waiting = false;
  private failure: Error | null = null;

  constructor(private readonly options: SceneStreamerOptions) {}

  /** True while something that the current view needs is missing. */
  get busy(): boolean {
    return this.waiting;
  }

  /** Why some needed chunks are missing. */
  get error(): Error | null {
    return this.failure;
  }

  get loadedParts(): number {
    return this.groups()
      .filter(({ state }) => state === 'loaded')
      .reduce((sum, { parts }) => sum + parts, 0);
  }

  /** Everything in memory, whether or not it is shown. */
  get loadedChunks(): readonly ChunkView[] {
    return this.groups().flatMap(({ views }) => views);
  }

  open(manifest: SceneManifest): void {
    this.close();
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
    for (const group of this.roots) this.unload(group);
    this.roots = [];
    if (this.layer) {
      this.options.view.removeProxies(this.layer);
      this.layer.dispose();
    }
    this.layer = null;
    this.failure = null;
    this.waiting = false;
  }

  /** Allows failed groups to be requested again by the next update. */
  retry(): void {
    this.failure = null;
    for (const group of this.groups()) {
      if (group.state === 'failed') group.state = 'idle';
    }
  }

  /** Adapts the scene to the camera. Returns whether the visible objects changed. */
  update(camera: PerspectiveCamera, viewportHeight: number): boolean {
    this.updates++;
    const visibility = new Visibility(camera, viewportHeight);
    const missing: { group: ChunkGroup; priority: number }[] = [];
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
          changed = true;
        } else if (group.state === 'idle') {
          // Compare both kinds of groups by how far they exceed the size that they need.
          const priority =
            (size / required) * (1 - 0.5 * visibility.distanceFromCenter(group.bounds));
          missing.push({ group, priority });
        }
      } else {
        if (group.state === 'loading') this.cancel(group);
        if (group.active && !large) {
          this.deactivate(group);
          changed = true;
        }
      }
      if (group.active) group.children.forEach(visit);
    };
    this.roots.forEach(visit);
    const complete = this.roots.length > 0 && this.roots.every(({ active }) => active);
    for (const assemblyId of this.shared) this.layer?.setVisible(assemblyId, !complete);

    missing.sort((a, b) => b.priority - a.priority);
    for (const { group } of missing) {
      if (this.openRequests >= MAX_CONCURRENT_REQUESTS) break;
      void this.load(group);
    }
    this.waiting =
      missing.length > 0 ||
      this.groups().some(({ state, active }) => state === 'loading' && !active);
    const evicted = this.evict();
    this.options.view.updateDetail((sizeM, bounds) => visibility.projectedDetail(sizeM, bounds));
    return evicted || changed;
  }

  private async load(group: ChunkGroup): Promise<void> {
    const request = new AbortController();
    group.request = request;
    group.state = 'loading';
    this.openRequests += group.chunks.length;
    const { source, resources } = this.options;
    const { signal } = request;
    const results = await Promise.allSettled(
      group.chunks.map(async ({ id }) => {
        try {
          const chunk = await this.limit(() => {
            signal.throwIfAborted();
            return source.chunk(id, this.revision, signal);
          });
          signal.throwIfAborted();
          return await ChunkView.create(chunk, resources);
        } finally {
          this.openRequests--;
        }
      }),
    );
    const views = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    const errors = results.flatMap((result) =>
      result.status === 'rejected' ? [toError(result.reason)] : [],
    );
    if (errors.length > 0 || signal.aborted) {
      // A cancelled group may already be loading again, so leave its state alone.
      views.forEach((view) => {
        view.dispose();
      });
      if (!signal.aborted) {
        group.state = 'failed';
        group.request = null;
        // A changed scene has to be loaded again, so it matters more than any other failure.
        this.failure =
          errors.find((error) => error instanceof StaleSceneError) ??
          this.failure ??
          errors[0] ??
          null;
      }
    } else {
      group.state = 'loaded';
      group.request = null;
      group.views = views;
      group.children = views.flatMap(({ chunk, proxies }) =>
        groupChunks(chunk.children, proxies, group.depth + 1, chunk.chunk.geometricErrorM),
      );
    }
    this.options.onProgress();
  }

  private cancel(group: ChunkGroup): void {
    group.request?.abort();
    group.request = null;
    group.state = 'idle';
  }

  private activate(group: ChunkGroup): void {
    group.active = true;
    this.options.view.addChunks(group.views);
    group.proxy?.layer.setVisible(group.proxy.assemblyId, false);
  }

  private deactivate(group: ChunkGroup): void {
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
    group.state = 'idle';
  }

  /** Removes the groups that were not needed for the longest time, the most detailed first. */
  private evict(): boolean {
    let excess = this.loadedParts - this.options.maxLoadedParts;
    if (excess <= 0) return false;
    let changed = false;
    const candidates = this.groups()
      .filter(({ state, lastNeeded }) => state === 'loaded' && lastNeeded < this.updates)
      .sort((a, b) => a.lastNeeded - b.lastNeeded || b.depth - a.depth);
    for (const group of candidates) {
      if (excess <= 0) break;
      const parts = descendants(group)
        .filter(({ state }) => state === 'loaded')
        .reduce((sum, loaded) => sum + loaded.parts, 0);
      excess -= parts;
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
