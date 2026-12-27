import {
  Box3,
  BoxGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { GraphicsBackend, Size, ViewerEngine } from './viewer-engine';

const observers: { callback: () => void; disconnect: ReturnType<typeof vi.fn> }[] = [];

class FakeResizeObserver {
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();
  constructor(callback: () => void) {
    observers.push({ callback, disconnect: this.disconnect });
  }
}

function setup(expectedSize?: Size) {
  let frames: FrameRequestCallback[] = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = [];
  });

  const flush = vi.fn();
  const getParameter = vi.fn(() => 4);
  const renderer = {
    shadowMap: {},
    info: { reset: vi.fn(), render: { calls: 0, triangles: 0 } },
    render: vi.fn(),
    compile: vi.fn(),
    getContext: () => ({ flush, getParameter, SAMPLES: 1 }),
    setRenderTarget: vi.fn(),
    setDrawingBufferSize: vi.fn(),
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  };
  const environmentDispose = vi.fn();
  const createEnvironment = vi.fn(() => ({
    texture: new Texture(),
    bytes: 0,
    dispose: environmentDispose,
  }));
  const backend: GraphicsBackend = {
    createRenderer: () => renderer as unknown as WebGLRenderer,
    createEnvironment,
  };

  const container = document.createElement('div');
  let size = { width: 800, height: 600 };
  Object.defineProperty(container, 'clientWidth', { get: () => size.width });
  Object.defineProperty(container, 'clientHeight', { get: () => size.height });

  const onContextChange = vi.fn();
  const engine = new ViewerEngine(
    { backgroundColor: '#1b2024', onContextChange, size: expectedSize },
    backend,
  );
  const { canvas } = engine;
  if (!expectedSize) engine.attach(container);

  return {
    engine,
    canvas,
    container,
    renderer,
    flush,
    onContextChange,
    createEnvironment,
    environmentDispose,
    pendingFrames: () => frames.length,
    runFrames: (limit = 500, intervalMs = 0) => {
      let count = 0;
      while (frames.length > 0 && count < limit) {
        const batch = frames;
        frames = [];
        batch.forEach((frame) => {
          frame(count * intervalMs);
        });
        count++;
      }
      return count;
    },
    resizeTo: (width: number, height: number) => {
      size = { width, height };
      observers.at(-1)?.callback();
    },
  };
}

describe('ViewerEngine', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws only when something changed', () => {
    const { engine, renderer, runFrames, pendingFrames } = setup();
    runFrames();
    renderer.render.mockClear();

    engine.requestRender();
    engine.requestRender();
    expect(pendingFrames()).toBe(1);
    expect(runFrames()).toBeLessThan(500);
    expect(renderer.render).toHaveBeenCalled();
    expect(pendingFrames()).toBe(0);
    engine.destroy();
  });

  it.each([
    { intervalMs: 16, expected: [] },
    { intervalMs: 50, expected: [0.8, 0.65, 0.5, 1] },
  ])('adapts the resolution of a moving picture to $intervalMs ms per frame', (example) => {
    const { engine, renderer, runFrames } = setup();
    runFrames();
    renderer.setDrawingBufferSize.mockClear();
    let frames = 60;
    vi.spyOn(engine.rig, 'update').mockImplementation(() => {
      if (frames-- > 0) engine.requestRender();
    });
    engine.requestRender();
    runFrames(500, example.intervalMs);
    // The last frame, when the picture stands still, has the full resolution again.
    const ratios = renderer.setDrawingBufferSize.mock.calls.map((call: unknown[]) => call[2]);
    expect(ratios).toEqual(example.expected);
    engine.destroy();
  });

  it('budgets full resolution and reads the sample count only once per context', () => {
    const { engine, canvas, renderer, resizeTo } = setup();
    const { getParameter } = renderer.getContext();
    const initial = engine.fullTargetBytes;
    expect(initial).toBe(800 * 600 * 40 + 2048 * 2048 * 8);
    canvas.width = 400;
    canvas.height = 300;
    expect(engine.diagnostics.targetBytes).toBeLessThan(initial);
    expect(engine.fullTargetBytes).toBe(initial);
    resizeTo(1000, 500);
    expect(engine.fullTargetBytes).toBeGreaterThan(initial);
    expect(getParameter).toHaveBeenCalledOnce();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(engine.fullTargetBytes).toBeGreaterThan(initial);
    expect(getParameter).toHaveBeenCalledTimes(2);
    engine.destroy();
  });

  it('follows the container size and ignores a hidden container', () => {
    const { engine, renderer, resizeTo } = setup();
    resizeTo(1000, 500);
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(1000, 500, 1);
    expect(engine.rig.camera.aspect).toBe(2);

    resizeTo(0, 0);
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(1000, 500, 1);
    engine.destroy();
  });

  it('keeps the panoramic overview transition when only the drawing resolution changes', () => {
    const { engine, renderer, runFrames, resizeTo } = setup();
    runFrames();
    const { rig } = engine;
    rig.setRecommendedView(
      { position: { x: 0, y: 0, z: 10 }, target: { x: 0, y: 0, z: 0 }, verticalFovDegrees: 45 },
      1.65,
    );
    // A slow drag lowered the resolution for the next movement.
    const drag = vi.spyOn(rig, 'update').mockImplementation(engine.requestRender);
    engine.requestRender();
    runFrames(12, 50);
    drag.mockRestore();
    runFrames();

    const start = rig.camera.position.clone();
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    rig.showOverview(true);
    now.mockReturnValue(225);
    runFrames(1);
    now.mockRestore();
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(800, 600, 0.8);
    // The camera is still halfway home when the renderer draws the prepared shadows.
    expect(rig.camera.position.x).toBeCloseTo(start.x / 2);

    resizeTo(1200, 600);
    expect(rig.camera.position.distanceTo(new Vector3(0, 0, 10))).toBeLessThan(1e-6);
    engine.destroy();
  });

  it('draws before there is a container, which then shows the picture at once', () => {
    const { engine, canvas, container, renderer, runFrames } = setup({ width: 800, height: 600 });
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
    engine.requestRender();
    runFrames();
    expect(renderer.render).toHaveBeenCalled();

    renderer.render.mockClear();
    renderer.setDrawingBufferSize.mockClear();
    engine.attach(container);
    expect(canvas.parentElement).toBe(container);
    expect(renderer.render).toHaveBeenCalledOnce();
    // The size was right, and changing it again would take several milliseconds.
    expect(renderer.setDrawingBufferSize).not.toHaveBeenCalled();
    engine.destroy();
  });

  it('keeps everything while it is taken out of the page', () => {
    const { engine, canvas, container, renderer, resizeTo, pendingFrames, runFrames } = setup();
    engine.requestRender();
    expect(pendingFrames()).toBe(1);
    engine.detach();
    engine.requestRender();
    expect(runFrames()).toBe(0);
    renderer.render.mockClear();
    expect(container.childElementCount).toBe(0);
    expect(observers.at(-1)?.disconnect).toHaveBeenCalled();
    resizeTo(1000, 500);
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(800, 600, 1);
    expect(renderer.dispose).not.toHaveBeenCalled();

    engine.attach(container);
    expect(canvas.parentElement).toBe(container);
    expect(renderer.render).toHaveBeenCalledOnce();
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(1000, 500, 1);
    engine.destroy();
  });

  it('hands shaders to the graphics device before the next picture', () => {
    const { engine, renderer, flush } = setup();
    const part = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 1);
    engine.prepareShaders(part);
    engine.prepareShadows(part);
    expect(renderer.compile).toHaveBeenCalledTimes(2);
    expect(flush).toHaveBeenCalledTimes(2);
    // Shadows need a variant for drawing into a texture.
    const targets = renderer.setRenderTarget.mock.calls.flat();
    expect(targets).toEqual([expect.any(WebGLRenderTarget), null]);
    engine.destroy();
  });

  it('pauses while the graphics context is lost and recovers afterwards', () => {
    const { engine, canvas, onContextChange, createEnvironment, pendingFrames } = setup();
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(onContextChange).toHaveBeenLastCalledWith(false);
    engine.requestRender();
    expect(pendingFrames()).toBe(0);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onContextChange).toHaveBeenLastCalledWith(true);
    expect(createEnvironment).toHaveBeenCalledTimes(2);
    expect(pendingFrames()).toBe(1);
    engine.destroy();
  });

  it('does not lose an already lost context again during disposal', () => {
    const { engine, canvas, renderer, environmentDispose } = setup();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    engine.destroy();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).not.toHaveBeenCalled();
    expect(environmentDispose).toHaveBeenCalledOnce();
  });

  it('releases everything once when destroyed', () => {
    const { engine, container, renderer, environmentDispose, pendingFrames } = setup();
    engine.contentChanged(new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)));
    engine.destroy();
    engine.destroy();
    engine.requestRender();

    expect(renderer.dispose).toHaveBeenCalledOnce();
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce();
    expect(environmentDispose).toHaveBeenCalledOnce();
    expect(observers.at(-1)?.disconnect).toHaveBeenCalled();
    expect(container.childElementCount).toBe(0);
    expect(pendingFrames()).toBe(0);
  });
});
