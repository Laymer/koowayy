import { ACESFilmicToneMapping, Box3, Color, Group, Scene, WebGLRenderer } from 'three';
import { CameraRig } from '../camera/camera-rig';
import { drawingBufferBytes } from '../diagnostics/gpu-memory';
import { RecentValues } from '../diagnostics/recent-values';
import { AdaptiveResolution } from './adaptive-resolution';
import { createEnvironment, EnvironmentMap, Lighting } from './lighting';

const MAX_PIXEL_RATIO = 2;
const MEASURED_FRAMES = 120;
/** Longer pauses mean that the page was in the background, not that drawing was slow. */
const MAX_FRAME_MS = 1000;

export interface EngineDiagnostics {
  /** Time between the latest frames while the camera moved. Null before the first movement. */
  readonly frameMs: { readonly mean: number | null; readonly p95: number | null };
  /** Time that the page itself needed per frame, without the graphics device. */
  readonly workP95Ms: number | null;
  /** Of the latest frame, including shadows. */
  readonly drawCalls: number;
  readonly triangles: number;
  /** Drawn pixels per CSS pixel while the camera moves. */
  readonly movingPixelRatio: number;
  /** Estimated memory of the picture, shadows and reflections. */
  readonly targetBytes: number;
}

export interface ViewerEngineOptions {
  readonly backgroundColor: string;
  /** Runs once per frame, after the camera moved and before drawing. */
  readonly onFrame?: () => void;
  /** Reports loss and recovery of the graphics context. */
  readonly onContextChange?: (available: boolean) => void;
}

/** Browser graphics functions, replaceable in tests that have no GPU. */
export interface GraphicsBackend {
  createRenderer(canvas: HTMLCanvasElement): WebGLRenderer;
  createEnvironment(renderer: WebGLRenderer): EnvironmentMap;
}

const webglBackend: GraphicsBackend = {
  createRenderer: (canvas) =>
    new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }),
  createEnvironment,
};

/**
 * Owns the canvas, renderer, camera and lighting, independent of Angular.
 *
 * Frames are drawn only when something changes. Callers own the objects they add to `content`
 * and must dispose them.
 */
export class ViewerEngine {
  readonly content = new Group();
  readonly rig: CameraRig;

  readonly canvas = document.createElement('canvas');
  /** Height of the canvas in CSS pixels. */
  viewportHeight = 0;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly lighting: Lighting;
  private readonly resizeObserver: ResizeObserver;
  private environment: EnvironmentMap;
  private frameRequest: number | null = null;
  /** Start of the latest frame if the camera was still moving then. */
  private movingSince: number | null = null;
  private pixelRatio = 1;
  private readonly resolution = new AdaptiveResolution();
  private readonly frameTimes = new RecentValues(MEASURED_FRAMES);
  private readonly workTimes = new RecentValues(MEASURED_FRAMES);
  private contextAvailable = true;
  private destroyed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: ViewerEngineOptions,
    private readonly backend: GraphicsBackend = webglBackend,
  ) {
    this.canvas.style.display = 'block';
    this.renderer = backend.createRenderer(this.canvas);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false; // Otherwise shadows are not counted.

    this.scene.background = new Color(options.backgroundColor);
    this.scene.add(this.content);
    this.lighting = new Lighting(this.scene);
    this.environment = backend.createEnvironment(this.renderer);
    this.scene.environment = this.environment.texture;

    this.rig = new CameraRig(this.canvas, this.requestRender);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    container.append(this.canvas);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.resize();
  }

  /** Call after changing `content`, with the bounds of everything that can be shown. */
  contentChanged(bounds: Box3): void {
    if (!bounds.isEmpty()) {
      this.lighting.fit(bounds);
      this.rig.setSceneBounds(bounds);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  readonly requestRender = (): void => {
    if (this.destroyed || !this.contextAvailable) return;
    this.frameRequest ??= requestAnimationFrame(this.renderFrame);
  };

  /** Releases all GPU resources and the graphics context. The engine cannot be used again. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelFrame();
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.rig.dispose();
    this.lighting.dispose();
    this.environment.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  get diagnostics(): EngineDiagnostics {
    const { frameTimes, renderer, canvas } = this;
    const { calls, triangles } = renderer.info.render;
    const gl = renderer.getContext();
    const samples = gl.getParameter(gl.SAMPLES) as number;
    return {
      frameMs: { mean: frameTimes.mean, p95: frameTimes.p95 },
      workP95Ms: this.workTimes.p95,
      drawCalls: calls,
      triangles,
      movingPixelRatio: this.fullPixelRatio * this.resolution.scale,
      targetBytes:
        drawingBufferBytes(canvas.width, canvas.height, samples) +
        this.lighting.shadowBytes +
        this.environment.bytes,
    };
  }

  private readonly renderFrame = (time = performance.now()): void => {
    const started = performance.now();
    // Clear this first: a camera that is still moving requests the next frame during update().
    this.frameRequest = null;
    this.rig.update();
    this.options.onFrame?.();
    const moving = this.hasFrameRequest();
    const frameMs = this.movingSince === null ? 0 : time - this.movingSince;
    this.movingSince = moving ? time : null;
    if (frameMs > 0 && frameMs < MAX_FRAME_MS) {
      this.frameTimes.add(frameMs);
      this.resolution.add(frameMs);
    }
    // The last frame of a movement is always sharp.
    this.setPixelRatio(this.fullPixelRatio * (moving ? this.resolution.scale : 1));
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.rig.camera);
    this.workTimes.add(performance.now() - started);
  };

  private get fullPixelRatio(): number {
    return Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
  }

  /** Changing the ratio clears the canvas, so call this only right before drawing. */
  private setPixelRatio(ratio: number): void {
    if (ratio === this.pixelRatio) return;
    this.pixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
  }

  private hasFrameRequest(): boolean {
    return this.frameRequest !== null;
  }

  private readonly resize = (): void => {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.setPixelRatio(this.fullPixelRatio);
    this.renderer.setSize(width, height);
    this.viewportHeight = height;
    this.rig.resize(width, height);
    // Resizing clears the canvas. Drawing now rather than in the next frame avoids a flash.
    if (this.contextAvailable) {
      this.movingSince = null;
      this.cancelFrame();
      this.renderFrame();
    }
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault(); // Without this the browser never restores the context.
    this.contextAvailable = false;
    this.cancelFrame();
    // Dispose now: after recovery these handles would belong to the previous context.
    this.environment.dispose();
    this.options.onContextChange?.(false);
  };

  private readonly onContextRestored = (): void => {
    this.contextAvailable = true;
    // Three.js uploads buffers again by itself, but rendered textures are lost.
    this.environment = this.backend.createEnvironment(this.renderer);
    this.scene.environment = this.environment.texture;
    this.renderer.shadowMap.needsUpdate = true;
    this.options.onContextChange?.(true);
    this.requestRender();
  };

  private cancelFrame(): void {
    if (this.frameRequest !== null) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
  }
}
