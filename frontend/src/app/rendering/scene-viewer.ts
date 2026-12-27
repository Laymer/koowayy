import { FacilityPanorama } from './camera/facility-panorama';
import { CITY_OFFSET, FacilityManifest } from './streaming/facility-layout';
import { CityFeeders } from './energy/harbor';
import { EnergyTrails } from './energy-trails';
import { EnergyNetwork, NetworkFlow, NetworkSite, NO_FLOW } from './energy/energy-network';
import { Box3, BoxGeometry, InstancedMesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { toError } from '../shared/to-error';
import { Bounds } from '../core/contracts/api';
import { PointerInput, PointerPosition } from './engine/pointer-input';
import { RecentValues } from './diagnostics/recent-values';
import { EngineDiagnostics, GraphicsBackend, Size, ViewerEngine } from './engine/viewer-engine';
import { GeometryCache } from './geometry/geometry-cache';
import { ProceduralGeometryProvider } from './geometry/generators';
import { ModelGeometryProvider } from './geometry/model-geometry-provider';
import { MaterialRegistry } from './materials/material-registry';
import { toBox } from './scene/bounds';
import { CombinedMesh } from './scene/combined-mesh';
import { ScenePart } from './scene/instance-batch';
import { HighlightColors, SceneHit, SceneView } from './scene/scene-view';
import { SceneSource, StaleSceneError } from './streaming/scene-source';
import { SceneStreamer } from './streaming/scene-streamer';
import { MAX_PARTS } from './streaming/scene-budget';

const MAX_REVISION_RETRIES = 3;
/** Part of the view that the controls of the network cover. */
const PANEL_HEIGHT = 0.2;
const SITE_ASPECT = 1.65;
/** Shows the energy moving from left to right. */
const NETWORK_DIRECTION = new Vector3(0.3, 0.55, 1).normalize();

export interface SceneStatus {
  /** `ready` means the current view has settled. */
  readonly phase: 'loading' | 'ready' | 'failed';
  /** Parts that are shown one by one. Assemblies that look small are shown as boxes. */
  readonly loadedParts: number;
  /** Zero until the overview is available. */
  readonly totalParts: number;
  /** Loaded parts whose geometry cannot be drawn. */
  readonly failedParts: number;
  readonly limited?: true;
  readonly error?: Error;
}

export interface ViewerDiagnostics extends EngineDiagnostics {
  /** Time to find the object under the pointer. */
  readonly pickP95Ms: number | null;
  /** Resident and reserved, including queued siblings and chunks outside the view. */
  readonly chunks: number;
  readonly parts: number;
  /** Estimated graphics memory, including loaded geometry that is not drawn now. */
  readonly gpuBytes: number;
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
  /** Parts to keep in memory, including those outside the view. */
  readonly maxLoadedParts?: number;
  /** False moves the camera without transitions. */
  readonly animate: boolean;
  /** Expected size of the container, to load the overview before there is one. */
  readonly size?: Size;
}

/** Whoever shows the view, or keeps it for later. */
export interface SceneListener {
  readonly onStatus: (status: SceneStatus) => void;
  /** The object under the pointer, and the pointer's position in the canvas. */
  readonly onHover: (hit: SceneHit | null, position: PointerPosition | null) => void;
  /** The user pinned an object, or cleared the pin by clicking empty space. */
  readonly onPin: (hit: SceneHit | null) => void;
  readonly onContextChange: (available: boolean) => void;
}

/**
 * Interactive view of one facility: loads its scene, draws it and reports what is pointed at. It works
 * without a page as well, so that a facility can be ready before somebody opens it.
 */
export class SceneViewer {
  private readonly geometries = new GeometryCache([
    new ProceduralGeometryProvider(),
    new ModelGeometryProvider((url, signal) => this.options.source.model(url, signal)),
  ]);
  private readonly materials = new MaterialRegistry();
  private readonly raycaster = new Raycaster();
  private readonly engine: ViewerEngine;
  private readonly view: SceneView;
  private readonly streamer: SceneStreamer;
  private readonly pointer: PointerInput;
  private trails: EnergyTrails | null = null;
  private reserve: EnergyTrails | null = null;
  private network: EnergyNetwork | null = null;
  private feeders: CityFeeders | null = null;
  private networkBytes = 0;
  private panorama: FacilityPanorama | null = null;
  private shadowBounds: Box3 | null = null;
  cityGrid: unknown = null;
  energyFlow: unknown = null;

  setEnergyFlow(fraction: number): void {
    this.trails?.setPower(fraction);
    this.engine.requestRender();
  }

  /** Draw the reserve only while the modular generators are supporting the grid. */
  setNetworkFlow(flow: NetworkFlow): void {
    this.reserve?.setPower(Math.sqrt(flow.reserve ?? 0));
    this.feeders?.setFlow(flow);
    this.network?.setFlow(flow);
    this.engine.requestRender();
  }

  /** Moves the camera to the facility, to what it supplies, or far enough away to see it all. */
  showSite(site: NetworkSite): void {
    const { network, surroundings, panorama } = this;
    if (panorama && (site === 'plant' || site === 'city')) {
      const view = site === 'plant' ? panorama.sites.station : panorama.sites.city;
      this.engine.rig.setRecommendedView(view.camera, SITE_ASPECT);
      this.engine.rig.showOverview(this.options.animate);
      return;
    }
    if (site === 'plant' || this.cityGrid || (panorama && site === 'system')) {
      this.showOverview();
      return;
    }
    if (!network || !surroundings) return;
    this.engine.rig.frame(site === 'system' ? surroundings : network.boundsOf(site), {
      direction: NETWORK_DIRECTION,
      animate: this.options.animate,
      tight: true,
      covered: PANEL_HEIGHT,
    });
  }

  private clearTrails(): void {
    this.feeders?.dispose();
    this.cityGrid = this.feeders = null;
    this.network?.dispose();
    this.network = null;
    this.networkBytes = 0;
    this.surroundings = null;
    this.panorama = null;
    this.shadowBounds = null;
    this.reserve?.dispose();
    this.reserve = null;
    this.trails?.dispose();
    this.trails = null;
    this.energyFlow = null;
  }

  private loading: AbortController | null = null;
  private hovered: SceneHit | null = null;
  private selected: Selection | null = null;
  private clicked: Selection | null = null;
  private previewed = false;
  private positioned = false;
  private sceneBounds: Box3 | null = null;
  /** The facility together with the grid and the data centre. */
  private surroundings: Box3 | null = null;
  private totalParts = 0;
  private status: SceneStatus | null = null;
  private readonly pickTimes = new RecentValues(120);
  private readonly settled: (() => void)[] = [];
  private revision = 0;
  private minimumRevision = 0;
  /** Keeps the shaders of parts, which are needed again whenever a scene is loaded. */
  private readonly partSample = new CombinedMesh([
    {
      mesh: new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 1),
      geometries: [new BoxGeometry()],
    },
  ]);

  constructor(
    private readonly options: SceneViewerOptions,
    private listener: SceneListener,
    backend?: GraphicsBackend,
  ) {
    this.engine = new ViewerEngine(
      {
        backgroundColor: options.backgroundColor,
        size: options.size,
        onContextChange: (available) => {
          this.listener.onContextChange(available);
        },
        onFrame: () => {
          this.stream();
          this.updateHover();
          const now = performance.now();
          const trailsMove = this.trails?.update(now, options.animate);
          const reserveMoves = this.reserve?.update(now, options.animate);
          const networkMoves = this.network?.update(now, options.animate);
          const feedersMove = this.feeders?.update(now, options.animate);
          if (trailsMove || reserveMoves || networkMoves || feedersMove)
            this.engine.requestRender();
          this.view.beforeDrawing();
          this.engine.prepareShadowMap(this.view.shadowCasters);
        },
      },
      backend,
    );
    this.engine.prepareShaders(this.partSample);
    this.engine.prepareShadows(this.partSample);
    this.view = new SceneView(this.engine.content, options.highlightColors);
    this.streamer = new SceneStreamer({
      source: options.source,
      view: this.view,
      resources: { geometries: this.geometries, materials: this.materials },
      maxLoadedParts: options.maxLoadedParts ?? MAX_PARTS,
      fixedBytes: () => this.engine.fullTargetBytes + this.view.boxBytes + this.networkBytes,
      onProgress: () => {
        this.stream();
      },
    });
    this.pointer = new PointerInput(this.engine.canvas, {
      onHoverMove: this.engine.requestRender,
      onClick: ({ ndc }) => {
        const hit = this.pick(ndc);
        this.clicked = hit && toSelection(hit);
        this.select(this.clicked);
        this.listener.onPin(hit);
      },
      onDoubleClick: () => {
        const bounds = this.clicked && this.boundsOf(this.clicked);
        if (bounds) this.engine.rig.frame(bounds, { animate: options.animate });
      },
    });
  }

  get phase(): SceneStatus['phase'] {
    return this.status?.phase ?? 'loading';
  }

  /** Replaces the listener. The new one learns the current status at once. */
  listen(listener: SceneListener): void {
    this.listener = listener;
    if (this.status) listener.onStatus(this.status);
  }

  /** Shows the view in a container. */
  attach(container: HTMLElement, minimumRevision = 0): void {
    this.minimumRevision = minimumRevision;
    this.engine.attach(container);
  }

  /** Takes the view out of the page and returns to the overview, ready to be shown again. */
  detach(): void {
    this.setEnergyFlow(0);
    this.setNetworkFlow(NO_FLOW);
    this.engine.detach();
    this.engine.rig.stop();
    this.pointer.reset();
    this.hovered = null;
    this.listener.onHover(null, null);
    this.clicked = null;
    this.preview(null);
    this.select(null);
    if (this.sceneBounds) this.showOverview(false);
  }

  /** Resources in use, for leak checks. */
  get resourceCounts(): { readonly geometries: number; readonly materials: number } {
    return { geometries: this.geometries.size, materials: this.materials.size };
  }

  get diagnostics(): ViewerDiagnostics {
    const engine = this.engine.diagnostics;
    const { chunks, parts, bytes } = this.streamer.reserved;
    return {
      ...engine,
      pickP95Ms: this.pickTimes.p95,
      chunks,
      parts,
      gpuBytes: engine.targetBytes + this.view.boxBytes + this.networkBytes + bytes,
    };
  }

  /** Loads the facility from the beginning. Resolves when the first view is complete. */
  async load(): Promise<void> {
    this.loading?.abort();
    const loading = new AbortController();
    this.loading = loading;
    const { signal } = loading;
    try {
      for (let retries = 0; ; retries++) {
        this.close();
        this.report('loading');
        try {
          await this.open(signal);
          signal.throwIfAborted();
          if (this.streamer.error) throw this.streamer.error;
          this.loading = null;
          this.stream();
          // Nobody can point at anything earlier.
          this.engine.prepareShaders(this.view.highlightSamples);
          return;
        } catch (error) {
          // A superseded manifest may reject late. Its retry would close the newer scene.
          if (
            !(error instanceof StaleSceneError) ||
            retries >= MAX_REVISION_RETRIES ||
            signal.aborted
          )
            throw error;
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      this.loading = null;
      if (error instanceof StaleSceneError) {
        // The last failed attempt can still own pending groups. Only the user starts again.
        this.close();
        this.engine.requestRender();
      }
      this.report('failed', toError(error));
    }
  }

  get canPause(): boolean {
    return this.phase === 'ready' && !this.engine.contextLost;
  }

  /** The revision of the resident scene, if the manifest has arrived. */
  get sceneRevision(): number | null {
    return this.sceneBounds ? this.revision : null;
  }

  /** Repeats what failed. Parts that are already shown stay. */
  retry(): void {
    if (this.sceneBounds) {
      this.streamer.retry();
      this.stream();
    } else {
      void this.load();
    }
  }

  /** Marks an object without moving the camera. The mark appears once the object is loaded. */
  select(selection: Selection | null): void {
    this.selected = selection;
    this.streamer.prioritize(selection && this.boundsOf(selection));
    this.markSelection();
  }

  /** Moves the camera to the selected object. Returns false while its position is unknown. */
  focusSelection(): boolean {
    const bounds = this.selected && this.boundsOf(this.selected);
    if (!bounds) return false;
    const { rig } = this.engine;
    const direction = rig.atPanorama ? this.panorama?.focusDirection(bounds) : undefined;
    rig.frame(bounds, { direction, animate: this.options.animate });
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

  showOverview(animate = this.options.animate): void {
    if (this.panorama) this.engine.rig.setRecommendedView(this.panorama.overview);
    this.engine.rig.showOverview(animate);
  }

  destroy(): void {
    this.loading?.abort();
    this.clearTrails();
    this.sceneBounds = null;
    this.pointer.dispose();
    this.streamer.close();
    this.view.dispose();
    this.engine.destroy();
  }

  private async open(signal: AbortSignal): Promise<void> {
    const manifest: FacilityManifest = await this.options.source.manifest(signal);
    signal.throwIfAborted();
    // Speculative preparation can finish after the page reads a newer plant revision.
    if (manifest.sceneRevision < this.minimumRevision) throw new StaleSceneError();
    const { rig } = this.engine;
    this.sceneBounds = toBox(manifest.bounds);
    this.totalParts = manifest.rootAssemblies.reduce(
      (sum, { descendantPartCount }) => sum + descendantPartCount,
      0,
    );
    this.revision = manifest.sceneRevision;
    this.energyFlow =
      manifest.rootAssemblies.find((a) => a.properties?.['energyFlow'])?.properties?.[
        'energyFlow'
      ] ?? null;
    const grid = manifest.rootAssemblies.find((a) => a.properties?.['cityGrid'])?.properties?.[
      'cityGrid'
    ];
    if (grid && typeof grid === 'object') {
      const feeders = manifest.rootAssemblies
        .filter((a) => a.properties?.['feeder'])
        .map(({ id, name, code, properties }) => ({
          ...properties,
          id,
          name,
          code,
          feeder: Number(properties?.['feeder']),
        }))
        .sort((a, b) => a.feeder - b.feeder);
      if (manifest.sites) {
        this.energyFlow = { ...(this.energyFlow as object), feeders };
      } else {
        this.cityGrid = { ...grid, feeders };
      }
      this.feeders = new CityFeeders(
        this.engine.content,
        grid as Record<string, unknown>,
        manifest.sites ? CITY_OFFSET : undefined,
      );
    }
    if (this.energyFlow) {
      this.trails = new EnergyTrails(this.engine.content, this.energyFlow);
      const paths = (this.energyFlow as { reservePaths?: unknown }).reservePaths;
      if (Array.isArray(paths))
        this.reserve = new EnergyTrails(this.engine.content, { paths }, 'reserve');
      this.network = EnergyNetwork.create(
        this.engine.content,
        this.energyFlow,
        manifest.sites ? (this.feeders?.intake ?? null) : undefined,
      );
    }
    // These buffers are allocated once per manifest. Only the proxy table grows on refinement.
    this.networkBytes =
      (this.trails?.bytes ?? 0) +
      (this.reserve?.bytes ?? 0) +
      (this.network?.bytes ?? 0) +
      (this.feeders?.bytes ?? 0);
    const network = this.network
      ? [
          this.network.boundsOf('grid'),
          this.network.boundsOf('dataCentre'),
          this.network.boundsOf('city'),
        ]
      : [];
    this.surroundings = this.sceneBounds.clone();
    for (const bounds of network) this.surroundings.union(bounds);
    this.streamer.open(manifest);
    if (manifest.sites) {
      this.panorama = new FacilityPanorama(manifest.sites, network);
      rig.setRecommendedView(this.panorama.overview);
    } else {
      rig.setRecommendedView(manifest.camera, this.energyFlow || this.cityGrid ? SITE_ASPECT : 1);
    }
    this.shadowBounds = this.sceneBounds;
    this.engine.contentChanged(this.sceneBounds, this.surroundings);
    // Keep the camera when the scene is loaded again because it changed.
    if (!this.positioned) rig.showOverview(false);
    this.positioned = true;
    this.markSelection();
    await new Promise<void>((resolve) => {
      this.settled.push(resolve);
      signal.addEventListener('abort', () => {
        resolve();
      });
      this.stream();
    });
  }

  /** Shows and requests what the camera needs now. */
  private stream(): void {
    if (!this.sceneBounds) return;
    const { streamer } = this;
    const { camera } = this.engine.rig;
    const changed = streamer.update(camera, this.engine.viewportHeight);
    const shadows = this.panorama?.localBounds(camera) ?? this.sceneBounds;
    if (streamer.shadowsChanged || shadows !== this.shadowBounds) {
      this.shadowBounds = shadows;
      this.engine.contentChanged(shadows, this.surroundings ?? this.sceneBounds);
    } else if (changed) {
      this.engine.requestRender();
    }
    if (changed) {
      this.markSelection();
      // The highlighted object may have been replaced.
      this.hovered = null;
      if (!this.previewed) this.view.highlight('hover', null);
    }
    const stale = streamer.error instanceof StaleSceneError;
    if (stale && !this.loading) {
      void this.load();
      return;
    }
    // Wake the load loop as soon as its revision is obsolete. Closing the scene
    // aborts every other group, including requests that might never finish.
    if (stale || !streamer.busy)
      this.settled.splice(0).forEach((resolve) => {
        resolve();
      });
    if (streamer.error && !this.loading) this.report('failed', streamer.error);
    else this.report(streamer.busy || this.loading ? 'loading' : 'ready');
  }

  private close(): void {
    this.clearTrails();
    this.sceneBounds = null;
    this.totalParts = 0;
    this.settled.length = 0;
    this.view.highlight('hover', null);
    this.view.highlight('selection', null);
    this.streamer.close();
    this.hovered = null;
    this.listener.onHover(null, null);
  }

  private report(phase: SceneStatus['phase'], error?: Error): void {
    const status = {
      phase,
      loadedParts: this.view.partCount,
      totalParts: this.totalParts,
      failedParts: this.view.failedParts,
      ...(this.streamer.limited && { limited: true as const }),
      ...(error && { error }),
    };
    const { status: previous } = this;
    if (
      previous?.phase === phase &&
      previous.error === error &&
      previous.limited === status.limited &&
      previous.loadedParts === status.loadedParts &&
      previous.totalParts === status.totalParts &&
      previous.failedParts === status.failedParts
    ) {
      return;
    }
    this.status = status;
    this.listener.onStatus(status);
  }

  /** Tints a loaded part, and outlines anything else whose bounds are known. */
  private markSelection(): void {
    const { selected } = this;
    const hit = selected?.kind === 'part' ? this.view.findPart(selected.id) : null;
    const bounds = selected && !hit ? this.boundsOf(selected) : null;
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
    this.listener.onHover(this.hovered, position);
  }

  private pick(ndc: PointerPosition['ndc']): SceneHit | null {
    const started = performance.now();
    const { camera } = this.engine.rig;
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, camera);
    const hit = this.view.pick(this.raycaster);
    this.pickTimes.add(performance.now() - started);
    return hit;
  }
}

function toSelection(hit: SceneHit): Selection {
  return {
    kind: hit.kind,
    id: hit.id,
    bounds: hit.kind === 'assembly' ? hit.assembly.bounds : null,
  };
}
