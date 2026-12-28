import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  Group,
  Mesh,
  Object3D,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { CameraRig } from '../camera/camera-rig';
import { drawingBufferBytes } from '../diagnostics/gpu-memory';
import { RecentValues } from '../diagnostics/recent-values';
import { AdaptiveResolution } from './adaptive-resolution';
import { createEnvironment, EnvironmentMap } from './environment';
import { Lighting, ShadowCasters } from './lighting';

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

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface ViewerEngineOptions {
  readonly backgroundColor: string;
  /** Expected size of the container, to start before there is one. */
  readonly size?: Size;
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

/** Three.js always enables these, about 1 ms each, but nothing here uses them. */
const UNUSED_EXTENSIONS: ReadonlySet<string> = new Set([
  'EXT_color_buffer_half_float',
  'EXT_texture_filter_anisotropic',
  'OES_texture_float_linear',
  'WEBGL_clip_cull_distance',
]);

function createContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const context = canvas.getContext('webgl2', {
    antialias: true,
    powerPreference: 'high-performance',
  });
  if (!context) throw new Error('WebGL 2 is not available');
  const enable = context.getExtension.bind(context) as (name: string) => unknown;
  const getExtension = (name: string) => (UNUSED_EXTENSIONS.has(name) ? null : enable(name));
  return Object.assign(context, { getExtension });
}

const webglBackend: GraphicsBackend = {
  createRenderer: (canvas) => {
    const renderer = new WebGLRenderer({ canvas, context: createContext(canvas) });
    // Reading the compiler's messages waits for each shader in turn, about 150 ms in total. All
    // shaders come from Three.js, so there is nothing to find in them.
    renderer.debug.checkShaderErrors = false;
    return renderer;
  },
  createEnvironment,
};

/**
 * Owns the canvas, renderer, camera and lighting, independent of Angular.
 *
 * Frames are drawn only when something changes, also before the canvas is part of a page. Callers own
 * the objects they add to `content` and must dispose them.
 */
export class ViewerEngine {
  readonly content = new Group();
  readonly rig: CameraRig;

  readonly canvas = document.createElement('canvas');
  private size: Size;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly lighting: Lighting;
  private readonly resizeObserver = new ResizeObserver(() => {
    this.fillContainer();
  });
  private container: HTMLElement | null = null;
  private environment: EnvironmentMap;
  private frameRequest: number | null = null;
  /** Start of the latest frame if the camera was still moving then. */
  private movingSince: number | null = null;
  private pixelRatio: number;
  private samples: number | null = null;
  private readonly resolution = new AdaptiveResolution();
  private readonly frameTimes = new RecentValues(MEASURED_FRAMES);
  private readonly workTimes = new RecentValues(MEASURED_FRAMES);
  private contextAvailable = true;
  private destroyed = false;
  private paused = false;

  constructor(
    private readonly options: ViewerEngineOptions,
    private readonly backend: GraphicsBackend = webglBackend,
  ) {
    this.canvas.style.display = 'block';
    this.size = options.size ?? { width: 0, height: 0 };
    // Every change of the size takes several milliseconds once the graphics context exists.
    this.pixelRatio = this.fullPixelRatio;
    this.canvas.width = Math.floor(this.size.width * this.pixelRatio);
    this.canvas.height = Math.floor(this.size.height * this.pixelRatio);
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
    if (this.size.height > 0) this.applySize();
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  /** Shows the picture in a container and follows its size. */
  attach(container: HTMLElement): void {
    this.detach();
    this.paused = false;
    this.container = container;
    container.append(this.canvas);
    this.resizeObserver.observe(container);
    this.fillContainer();
  }

  /** Takes the canvas out of the page. The engine keeps everything and can be attached again. */
  detach(): void {
    this.paused = true;
    this.cancelFrame();
    this.resizeObserver.disconnect();
    this.container = null;
    this.canvas.remove();
  }

  /**
   * Compiles the shaders for objects with the same materials, without waiting for them. They stay
   * ready for as long as these materials exist.
   */
  prepareShaders(samples: Object3D): void {
    if (!this.contextAvailable) return;
    this.renderer.compile(samples, this.rig.camera, this.scene);
    // Otherwise the browser hands the shaders over only with the next picture.
    this.renderer.getContext().flush();
  }

  /** Compiles the shader that draws the shadow of a mesh, like prepareShaders(). */
  prepareShadows(sample: Mesh): void {
    const shadow = new Mesh(sample.geometry, sample.customDepthMaterial);
    // Three.js uses another variant while it draws into a texture.
    const target = new WebGLRenderTarget(1, 1);
    this.renderer.setRenderTarget(target);
    this.prepareShaders(shadow);
    this.renderer.setRenderTarget(null);
    target.dispose();
  }

  /**
   * Call after changing `content`, with the bounds of everything that can be shown. Objects outside
   * `bounds` but inside `surroundings` have no shadows, which keeps those of the rest sharp.
   */
  contentChanged(bounds: Box3, surroundings = bounds): void {
    if (!bounds.isEmpty()) {
      this.lighting.fit(bounds);
      this.rig.setSceneBounds(surroundings);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /** Called with the active chunk casters after streaming has updated the camera and scene. */
  prepareShadowMap(casters: ShadowCasters): void {
    const { shadowMap } = this.renderer;
    shadowMap.needsUpdate = this.lighting.updateCasters(
      this.rig.camera,
      casters,
      shadowMap.needsUpdate,
      this.renderer,
    );
  }

  readonly requestRender = (): void => {
    if (this.paused || this.destroyed || !this.contextAvailable || this.viewportHeight === 0)
      return;
    this.frameRequest ??= requestAnimationFrame(this.renderFrame);
  };

  /** Releases all GPU resources and the graphics context. The engine cannot be used again. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelFrame();
    this.detach();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.rig.dispose();
    this.lighting.dispose();
    if (this.contextAvailable) this.environment.dispose();
    this.scene.clear();
    this.renderer.dispose();
    if (this.contextAvailable) this.renderer.forceContextLoss();
  }

  get contextLost(): boolean {
    return !this.contextAvailable;
  }

  /** Height of the canvas in CSS pixels. */
  get viewportHeight(): number {
    return this.size.height;
  }

  /** Reserve the final sharp frame even while motion temporarily lowers the resolution. */
  get fullTargetBytes(): number {
    return this.targetBytes(
      Math.floor(this.size.width * this.fullPixelRatio),
      Math.floor(this.size.height * this.fullPixelRatio),
    );
  }

  private targetBytes(width: number, height: number): number {
    if (this.samples === null) {
      // Querying WebGL can block. Read the default framebuffer once per context.
      const gl = this.renderer.getContext();
      this.samples = gl.getParameter(gl.SAMPLES) as number;
    }
    return (
      drawingBufferBytes(width, height, this.samples) +
      this.lighting.shadowBytes +
      this.environment.bytes
    );
  }

  get diagnostics(): EngineDiagnostics {
    const { frameTimes, renderer, canvas } = this;
    const { calls, triangles } = renderer.info.render;
    return {
      frameMs: { mean: frameTimes.mean, p95: frameTimes.p95 },
      workP95Ms: this.workTimes.p95,
      drawCalls: calls,
      triangles,
      movingPixelRatio: this.fullPixelRatio * this.resolution.scale,
      targetBytes: this.targetBytes(canvas.width, canvas.height),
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
    // The CSS size is unchanged. Resizing the rig here could move a panoramic overview
    // after streaming, picking and shadow culling have already used the camera.
    this.renderer.setDrawingBufferSize(this.size.width, this.size.height, ratio);
  }

  private applySize(): void {
    const { width, height } = this.size;
    this.renderer.setDrawingBufferSize(width, height, this.pixelRatio);
    this.canvas.style.width = `${String(width)}px`;
    this.canvas.style.height = `${String(height)}px`;
    this.rig.resize(width, height);
  }

  private hasFrameRequest(): boolean {
    return this.frameRequest !== null;
  }

  private fillContainer(): void {
    if (!this.container) return;
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    if (width !== this.size.width || height !== this.size.height) {
      this.size = { width, height };
      this.pixelRatio = this.fullPixelRatio;
      this.applySize();
    }
    // Resizing clears the canvas. Drawing now rather than in the next frame avoids a flash.
    this.drawNow();
  }

  private drawNow(): void {
    if (!this.contextAvailable) return;
    this.movingSince = null;
    this.cancelFrame();
    this.renderFrame();
  }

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
    this.samples = null;
    // Three.js uploads buffers again by itself, but rendered textures are lost.
    this.environment = this.backend.createEnvironment(this.renderer);
    this.scene.environment = this.environment.texture;
    this.renderer.shadowMap.needsUpdate = true;
    this.lighting.invalidate();
    this.options.onContextChange?.(true);
    this.requestRender();
  };

  private cancelFrame(): void {
    if (this.frameRequest !== null) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
  }
}
