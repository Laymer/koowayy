import { Box3, Texture, Vector3, WebGLRenderer } from 'three';
import { GraphicsBackend, ViewerEngine } from './viewer-engine';

const observers: { callback: () => void; disconnect: ReturnType<typeof vi.fn> }[] = [];

class FakeResizeObserver {
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();
  constructor(callback: () => void) {
    observers.push({ callback, disconnect: this.disconnect });
  }
}

function setup() {
  let frames: FrameRequestCallback[] = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = [];
  });

  const renderer = {
    shadowMap: {},
    info: { reset: vi.fn(), render: { calls: 0, triangles: 0 } },
    render: vi.fn(),
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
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
    container,
    { backgroundColor: '#1b2024', onContextChange },
    backend,
  );
  const canvas = container.querySelector('canvas');
  if (!canvas) throw new Error('missing canvas');

  return {
    engine,
    canvas,
    container,
    renderer,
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
    renderer.setPixelRatio.mockClear();
    let frames = 60;
    vi.spyOn(engine.rig, 'update').mockImplementation(() => {
      if (frames-- > 0) engine.requestRender();
    });
    engine.requestRender();
    runFrames(500, example.intervalMs);
    // The last frame, when the picture stands still, has the full resolution again.
    expect(renderer.setPixelRatio.mock.calls.flat()).toEqual(example.expected);
    engine.destroy();
  });

  it('follows the container size and ignores a hidden container', () => {
    const { engine, renderer, resizeTo } = setup();
    resizeTo(1000, 500);
    expect(renderer.setSize).toHaveBeenLastCalledWith(1000, 500);
    expect(engine.rig.camera.aspect).toBe(2);

    resizeTo(0, 0);
    expect(renderer.setSize).toHaveBeenLastCalledWith(1000, 500);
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

  it('releases everything once when destroyed', () => {
    const { engine, container, renderer, environmentDispose, pendingFrames } = setup();
    engine.contentChanged(new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)));
    engine.destroy();
    engine.destroy();
    engine.requestRender();

    expect(renderer.dispose).toHaveBeenCalledOnce();
    expect(renderer.forceContextLoss).toHaveBeenCalledOnce();
    expect(environmentDispose).toHaveBeenCalledOnce();
    expect(observers.at(-1)?.disconnect).toHaveBeenCalledOnce();
    expect(container.childElementCount).toBe(0);
    expect(pendingFrames()).toBe(0);
  });
});
