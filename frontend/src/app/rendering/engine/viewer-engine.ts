import { ACESFilmicToneMapping, Box3, Color, Group, Scene, WebGLRenderer } from 'three';
import { CameraRig } from '../camera/camera-rig';
import { createEnvironment, EnvironmentMap, Lighting } from './lighting';

const MAX_PIXEL_RATIO = 2;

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

  private readonly renderFrame = (): void => {
    // Clear this first: a camera that is still moving requests the next frame during update().
    this.frameRequest = null;
    this.rig.update();
    this.options.onFrame?.();
    this.renderer.render(this.scene, this.rig.camera);
  };

  private readonly resize = (): void => {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(width, height);
    this.viewportHeight = height;
    this.rig.resize(width, height);
    // Resizing clears the canvas. Drawing now rather than in the next frame avoids a flash.
    if (this.contextAvailable) {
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
