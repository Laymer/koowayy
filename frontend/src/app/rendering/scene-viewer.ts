import { Box3, Raycaster } from 'three';
import { toError } from '../shared/to-error';
import { Bounds, ChunkDescriptor, SceneManifest } from '../core/contracts/api';
import { PointerInput, PointerPosition } from './engine/pointer-input';
import { GraphicsBackend, ViewerEngine } from './engine/viewer-engine';
import { GeometryCache } from './geometry/geometry-cache';
import { ProceduralGeometryProvider } from './geometry/generators';
import { ModelGeometryProvider } from './geometry/model-geometry-provider';
import { MaterialRegistry } from './materials/material-registry';
import { ChunkView } from './scene/chunk-view';
import { ScenePart } from './scene/instance-batch';
import { HighlightColors, SceneHit, SceneView, toBox } from './scene/scene-view';
import { limitConcurrency } from './streaming/concurrency';
import { SceneSource, StaleSceneError } from './streaming/scene-source';

const MAX_CONCURRENT_REQUESTS = 4;
const MAX_REVISION_RETRIES = 3;

export interface SceneStatus {
  readonly phase: 'loading' | 'ready' | 'failed';
  readonly loadedParts: number;
  /** Zero until the overview is available. */
  readonly totalParts: number;
  /** Loaded parts whose geometry cannot be drawn. */
  readonly failedParts: number;
  readonly error?: Error;
}

/** Object that the application wants to be marked, whether or not it is loaded. */
export interface Selection {
  readonly kind: SceneHit['kind'];
  readonly id: string;
  /** World bounds, if known. Loaded parts do not need them. */
  readonly bounds: Bounds | null;
}

export interface SceneViewerOptions {
  readonly source: SceneSource;
  readonly backgroundColor: string;
  readonly highlightColors: HighlightColors;
  /** False moves the camera without transitions. */
  readonly animate: boolean;
  readonly onStatus: (status: SceneStatus) => void;
  /** The object under the pointer, and the pointer's position in the canvas. */
  readonly onHover: (hit: SceneHit | null, position: PointerPosition | null) => void;
  /** The user pinned an object, or cleared the pin by clicking empty space. */
  readonly onPin: (hit: SceneHit | null) => void;
  readonly onContextChange: (available: boolean) => void;
}

/** Interactive view of one facility: loads its scene, draws it and reports what is pointed at. */
export class SceneViewer {
  private readonly geometries = new GeometryCache([
    new ProceduralGeometryProvider(),
    new ModelGeometryProvider((url) => this.options.source.model(url)),
  ]);
  private readonly materials = new MaterialRegistry();
  private readonly raycaster = new Raycaster();
  private readonly engine: ViewerEngine;
  private readonly view: SceneView;
  private readonly pointer: PointerInput;
  private loading: AbortController | null = null;
  private hovered: SceneHit | null = null;
  private selected: Selection | null = null;
  private previewed = false;
  private failedParts = 0;
  /** The engine draws its first frame during construction, before anything can be picked. */
  private canPick = false;

  constructor(
    container: HTMLElement,
    private readonly options: SceneViewerOptions,
    backend?: GraphicsBackend,
  ) {
    this.engine = new ViewerEngine(
      container,
      {
        backgroundColor: options.backgroundColor,
        onContextChange: options.onContextChange,
        onFrame: () => {
          if (this.canPick) this.updateHover();
        },
      },
      backend,
    );
    this.view = new SceneView(
      this.engine.content,
      { geometries: this.geometries, materials: this.materials },
      options.highlightColors,
    );
    this.pointer = new PointerInput(this.engine.canvas, {
      onHoverMove: this.engine.requestRender,
      onClick: ({ ndc }) => {
        const hit = this.pick(ndc);
        this.select(hit && toSelection(hit));
        options.onPin(hit);
      },
      onDoubleClick: ({ ndc }) => {
        const hit = this.pick(ndc);
        const bounds = hit && this.view.boundsOf(hit);
        if (bounds) this.engine.rig.frame(bounds, { animate: options.animate });
      },
    });
    this.canPick = true;
  }

  /** Resources in use, for leak checks. */
  get resourceCounts(): { readonly geometries: number; readonly materials: number } {
    return { geometries: this.geometries.size, materials: this.materials.size };
  }

  /** Loads the facility, or loads it again after a failure. */
  async load(): Promise<void> {
    this.loading?.abort();
    const loading = new AbortController();
    this.loading = loading;
    const { signal } = loading;
    let totalParts: number | undefined;
    try {
      for (let retries = 0; ; retries++) {
        totalParts = undefined;
        this.reset();
        this.report('loading', 0);
        try {
          const manifest = await this.options.source.manifest(signal);
          signal.throwIfAborted();
          totalParts = manifest.rootAssemblies.reduce(
            (sum, { descendantPartCount }) => sum + descendantPartCount,
            0,
          );
          await this.loadScene(manifest, totalParts, signal);
          this.report('ready', totalParts);
          return;
        } catch (error) {
          if (!(error instanceof StaleSceneError) || retries >= MAX_REVISION_RETRIES) throw error;
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      loading.abort(); // Stop the remaining requests of this attempt.
      this.report('failed', totalParts ?? 0, toError(error));
    }
  }

  /** Marks an object without moving the camera. The mark appears once the object is loaded. */
  select(selection: Selection | null): void {
    this.selected = selection;
    this.markSelection();
  }

  /** Moves the camera to the selected object. Returns false while its position is unknown. */
  focusSelection(): boolean {
    const bounds = this.selected && this.boundsOf(this.selected);
    if (!bounds) return false;
    this.engine.rig.frame(bounds, { animate: this.options.animate });
    return true;
  }

  /** Outlines a region while the user points at it outside the 3D view. */
  preview(bounds: Bounds | null): void {
    this.previewed = bounds !== null;
    if (bounds) this.view.outline('hover', toBox(bounds));
    else this.view.highlight('hover', this.hovered);
    this.engine.requestRender();
  }

  findPart(id: string): ScenePart | null {
    const hit = this.view.findPart(id);
    return hit?.kind === 'part' ? hit.part : null;
  }

  partsOf(assemblyId: string): readonly ScenePart[] {
    return this.view.partsOf(assemblyId);
  }

  showOverview(): void {
    this.engine.rig.showOverview(this.options.animate);
  }

  destroy(): void {
    this.loading?.abort();
    this.canPick = false;
    this.pointer.dispose();
    this.view.dispose();
    this.engine.destroy();
  }

  private async loadScene(
    manifest: SceneManifest,
    totalParts: number,
    signal: AbortSignal,
  ): Promise<void> {
    const bounds = toBox(manifest.bounds);
    this.view.showProxies(manifest);
    this.engine.rig.setRecommendedView(manifest.camera);
    this.engine.contentChanged(bounds);
    this.engine.rig.showOverview(false);
    this.markSelection();
    this.report('loading', totalParts);

    const request = limitConcurrency(MAX_CONCURRENT_REQUESTS);
    const loadChunk = async ({ id }: ChunkDescriptor, views: ChunkView[]): Promise<void> => {
      const chunk = await request(() => {
        signal.throwIfAborted();
        return this.options.source.chunk(id, manifest.sceneRevision, signal);
      });
      const view = await ChunkView.create(chunk, {
        geometries: this.geometries,
        materials: this.materials,
      });
      views.push(view);
      await settleAll(chunk.children.map((child) => loadChunk(child, views)));
    };

    const byAssembly = new Map<string, ChunkDescriptor[]>();
    for (const chunk of manifest.rootChunks) {
      byAssembly.set(chunk.assemblyId, [...(byAssembly.get(chunk.assemblyId) ?? []), chunk]);
    }
    await settleAll(
      Array.from(byAssembly, async ([assemblyId, chunks]) => {
        const views: ChunkView[] = [];
        try {
          await settleAll(chunks.map((chunk) => loadChunk(chunk, views)));
          signal.throwIfAborted();
        } catch (error) {
          views.forEach((view) => {
            view.dispose();
          });
          throw error;
        }
        this.view.activate(views, assemblyId);
        this.failedParts += views.reduce((sum, view) => sum + view.failedParts, 0);
        this.engine.contentChanged(bounds);
        this.markSelection();
        this.report('loading', totalParts);
      }),
    );
    signal.throwIfAborted();
    this.view.removeProxies();
    this.engine.contentChanged(bounds);
  }

  private reset(): void {
    this.view.clear();
    this.hovered = null;
    this.failedParts = 0;
    this.options.onHover(null, null);
  }

  private report(phase: SceneStatus['phase'], totalParts: number, error?: Error): void {
    this.options.onStatus({
      phase,
      loadedParts: this.view.partCount,
      totalParts,
      failedParts: this.failedParts,
      ...(error && { error }),
    });
  }

  private markSelection(): void {
    const { selected } = this;
    const hit = selected?.kind === 'part' ? this.view.findPart(selected.id) : null;
    const bounds = selected?.kind === 'assembly' ? this.boundsOf(selected) : null;
    if (bounds) this.view.outline('selection', bounds);
    else this.view.highlight('selection', hit);
    this.engine.requestRender();
  }

  private boundsOf(selection: Selection): Box3 | null {
    const hit = selection.kind === 'part' ? this.view.findPart(selection.id) : null;
    if (hit) return this.view.boundsOf(hit);
    return selection.bounds && toBox(selection.bounds);
  }

  /** Runs once per drawn frame, so that camera and content changes also update the hover. */
  private updateHover(): void {
    const position = this.pointer.hovering;
    const hit = position ? this.pick(position.ndc) : null;
    if (hit?.id !== this.hovered?.id || hit?.kind !== this.hovered?.kind) {
      this.hovered = hit;
      if (!this.previewed) this.view.highlight('hover', hit);
    }
    this.options.onHover(this.hovered, position);
  }

  private pick(ndc: PointerPosition['ndc']): SceneHit | null {
    const { camera } = this.engine.rig;
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, camera);
    return this.view.pick(this.raycaster);
  }
}

/** Waits for all tasks to finish, then fails with the first error. */
async function settleAll(tasks: readonly Promise<void>[]): Promise<void> {
  const results = await Promise.allSettled(tasks);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

function toSelection(hit: SceneHit): Selection {
  return {
    kind: hit.kind,
    id: hit.id,
    bounds: hit.kind === 'assembly' ? hit.assembly.bounds : null,
  };
}
