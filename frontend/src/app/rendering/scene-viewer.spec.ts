import {
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { SceneChunk, SceneManifest } from '../core/contracts/api';
import { GraphicsBackend, ViewerEngine } from './engine/viewer-engine';
import type { ModelSource } from './geometry/model-geometry-provider';
import { MaterialRegistry } from './materials/material-registry';
import { ProxyLayer } from './scene/proxy-layer';
import { BoxMesh } from './scene/box-mesh';
import { CombinedMesh, SurfaceMesh } from './scene/combined-mesh';
import { SceneHit, SceneView } from './scene/scene-view';
import { SceneStatus, SceneViewer } from './scene-viewer';
import { StaleSceneError } from './streaming/scene-source';
import { SceneStreamer } from './streaming/scene-streamer';
import {
  BOLT_IDS,
  BOLT_PERCENTAGES,
  boltOffset,
  JOINT_ID,
  JOINT_POSITION,
  jointChunk,
  jointManifest,
} from './testing/joint-scene';

const PLANT = '3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69';
const WIDTH = 1000;
const HEIGHT = 800;

class FakeResizeObserver {
  observe(): void {
    // Tests never resize.
  }
  disconnect(): void {
    // Nothing to stop.
  }
}

const backend: GraphicsBackend = {
  createRenderer: () =>
    ({
      shadowMap: {},
      info: { reset: () => undefined, render: { calls: 7, triangles: 900 } },
      getContext: () => ({ SAMPLES: 1, getParameter: () => 4, flush: () => undefined }),
      render: () => undefined,
      compile: () => undefined,
      setRenderTarget: () => undefined,
      setDrawingBufferSize: () => undefined,
      dispose: () => undefined,
      forceContextLoss: () => undefined,
    }) as unknown as WebGLRenderer,
  createEnvironment: () => ({ texture: new Texture(), bytes: 1000, dispose: () => undefined }),
};

/** Private parts that these tests look at directly. */
const internals = (viewer: SceneViewer) =>
  viewer as unknown as {
    readonly engine: ViewerEngine;
    readonly view: SceneView;
    readonly streamer: SceneStreamer;
  };

/** Meshes of the loaded parts, which are drawn together. */
function partMeshes(viewer: SceneViewer): readonly SurfaceMesh[] {
  return internals(viewer).streamer.loadedChunks.flatMap(({ batches }) =>
    batches.flatMap((batch) => batch.meshes),
  );
}

/** Highlights and outlines. Parts and boxes have meshes of their own. */
const marks = (viewer: SceneViewer) =>
  internals(viewer).engine.content.children.flatMap(({ children }) =>
    children.filter((child) => !(child instanceof CombinedMesh || child instanceof BoxMesh)),
  );

function setup(
  source: Partial<{
    manifest: () => SceneManifest | Promise<SceneManifest>;
    chunk: (id: string, revision: number, signal: AbortSignal) => SceneChunk | Promise<SceneChunk>;
    model: ModelSource;
  }> = {},
) {
  let frame: FrameRequestCallback | null = null;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    frame = null;
  });
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: WIDTH });
  Object.defineProperty(container, 'clientHeight', { value: HEIGHT });

  const statuses: SceneStatus[] = [];
  const pins: (SceneHit | null)[] = [];
  let hovered: SceneHit | null = null;
  const manifest = vi.fn(source.manifest ?? (() => jointManifest(PLANT)));
  const chunk = vi.fn(source.chunk ?? (() => jointChunk(PLANT)));
  const viewer = new SceneViewer(
    {
      source: {
        manifest: () => Promise.resolve().then(manifest),
        model: source.model ?? (() => Promise.reject(new Error('This scene has no models'))),
        chunk: (id, revision, signal) => Promise.resolve().then(() => chunk(id, revision, signal)),
      },
      backgroundColor: '#1b2024',
      highlightColors: { hover: '#3cc4b4', selection: '#f2b33d' },
      animate: false,
    },
    {
      onStatus: (status) => statuses.push(status),
      onHover: (hit) => {
        hovered = hit;
      },
      onPin: (hit) => pins.push(hit),
      onContextChange: () => undefined,
    },
    backend,
  );
  viewer.attach(container);
  const canvas = container.querySelector('canvas');
  if (!canvas) throw new Error('missing canvas');
  canvas.setPointerCapture = () => undefined; // The simulated pointer is not a real one.
  canvas.releasePointerCapture = () => undefined;
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, HEIGHT);

  const draw = () => {
    for (let i = 0; i < 300 && frame; i++) {
      const current = frame;
      frame = null;
      current(0);
    }
  };
  const { camera } = internals(viewer).engine.rig;
  const toScreen = (world: Vector3) => {
    camera.updateMatrixWorld();
    const { x, y } = world.clone().project(camera);
    return { clientX: ((x + 1) / 2) * WIDTH, clientY: ((1 - y) / 2) * HEIGHT };
  };
  let lastClient = { clientX: 0, clientY: 0 };
  const send = (type: string, world: Vector3, offset = 0, detail = 0) => {
    draw(); // The camera turns to its target when a frame is drawn.
    const { clientX, clientY } = toScreen(world);
    lastClient = { clientX, clientY };
    canvas.dispatchEvent(
      new PointerEvent(type, { clientX: clientX + offset, clientY, pointerType: 'mouse', detail }),
    );
    draw();
  };
  /** Like a browser, which also sends `click` after dragging. */
  const click = (world: Vector3, { offset = 0, count = 1 } = {}) => {
    send('pointerdown', world);
    send('pointerup', world, offset);
    send('click', world, offset, count);
    if (count === 2) send('dblclick', world, offset, count);
  };
  return {
    viewer,
    container,
    statuses,
    pins,
    manifest,
    chunk,
    draw,
    send,
    click,
    camera,
    hovered: () => hovered,
    /** Where the last event of `send` was. */
    lastPointer: () => lastClient,
  };
}

/** Centre of the top of a bolt head. */
const boltHead = (index: number) => {
  const { x, z } = boltOffset(index);
  return new Vector3(x, 0.035, z).add(new Vector3(...JOINT_POSITION));
};
const hitId = (hit: SceneHit | null | undefined) => hit?.id;

describe('SceneViewer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('cancels the old model on reload and ignores its late bytes without reporting a failure', async () => {
    const chunk = structuredClone(jointChunk(PLANT));
    const washer = Object.values(chunk.definitions).find(({ code }) => code === 'WA-M16');
    if (!washer) throw new Error('No washer');
    washer.geometry = { type: 'MODEL_FILE', url: '/api/v1/models/impeller' };
    let finish: () => void = () => undefined;
    const download = vi.fn<ModelSource>(
      () =>
        new Promise((resolve) => {
          finish = () => {
            resolve(new ArrayBuffer(16));
          };
        }),
    );
    const read = vi.fn(() => jointChunk(PLANT)).mockReturnValueOnce(chunk);
    const { viewer, statuses } = setup({ chunk: read, model: download });
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const old = viewer.load();
      await vi.waitFor(() => {
        expect(download).toHaveBeenCalledOnce();
      });
      const request = download.mock.calls[0]?.[1];
      expect(request?.aborted).toBe(false);
      const current = viewer.load();
      expect(request?.aborted).toBe(true);
      await Promise.all([old, current]);
      const settled = statuses.length;
      finish();
      await new Promise((resolve) => setTimeout(resolve));
      expect(statuses).toHaveLength(settled);
      expect(statuses.at(-1)).toMatchObject({ phase: 'ready', failedParts: 0 });
      expect(report).not.toHaveBeenCalled();
    } finally {
      report.mockRestore();
      viewer.destroy();
    }
    expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('activates the auxiliary lines only for reserve dispatch and releases them on exit', async () => {
    const m = jointManifest(PLANT);
    const energyFlow = {
      paths: [
        [
          [0, 0, 0],
          [1, 0, 0],
        ],
      ],
      reservePaths: [
        [
          [0, 1, 0],
          [1, 1, 0],
        ],
      ],
    };
    const { viewer, draw } = setup({
      manifest: () => ({
        ...m,
        rootAssemblies: m.rootAssemblies.map((a) => ({ ...a, properties: { energyFlow } })),
      }),
    });
    await viewer.load();
    const [main, reserve] = internals(viewer).engine.content.children.filter(
      (c) => c.renderOrder === 11,
    );
    viewer.setEnergyFlow(1);
    const flow = { exported: 1, cityLoad: 1, region: 0.6, dataCentre: 0, dataCentreLoad: 0 };
    viewer.setNetworkFlow(flow);
    draw();
    expect(main?.visible).toBe(true);
    expect(reserve?.visible).toBe(false);
    viewer.setNetworkFlow({ ...flow, reserve: 0.8 });
    draw();
    expect(reserve?.visible).toBe(true);
    expect(viewer.diagnostics.gpuBytes).toBeGreaterThan(0);
    viewer.detach();
    expect(reserve?.visible).toBe(false);
    viewer.destroy();
    expect(reserve?.parent).toBeNull();
  });

  it('clears live traces on detach and removes the metadata on destruction', async () => {
    const m = jointManifest(PLANT);
    const energyFlow = {
      paths: [
        [
          [0, 0, 0],
          [1, 0, 0],
        ],
      ],
    };
    const { viewer, draw } = setup({
      manifest: () => ({
        ...m,
        rootAssemblies: m.rootAssemblies.map((a) => ({ ...a, properties: { energyFlow } })),
      }),
    });
    await viewer.load();
    expect(viewer.energyFlow).toEqual(energyFlow);
    viewer.setEnergyFlow(1);
    draw();
    const trails = internals(viewer).engine.content.children.filter((c) => c.renderOrder === 11);
    expect(trails[0]?.visible).toBe(true);
    viewer.detach();
    expect(trails[0]?.visible).toBe(false);
    viewer.destroy();
    expect(viewer.energyFlow).toBeNull();
    expect(trails[0]?.parent).toBeNull();
  });

  it('links district assemblies in feeder order and clears the routes when leaving a city', async () => {
    const m = jointManifest(PLANT);
    const cityGrid = {
      paths: [
        [
          [0, 0, 0],
          [1, 1, 1],
        ],
      ],
      windows: [[0, 1, 0]],
    };
    const root = m.rootAssemblies[0];
    if (!root) throw new Error('Missing root');
    const { viewer, draw } = setup({
      manifest: () => ({
        ...m,
        rootAssemblies: [
          { ...root, properties: { cityGrid } },
          { ...root, id: 'second', properties: { feeder: 2 } },
          { ...root, id: 'first', properties: { feeder: 1 } },
        ],
      }),
    });
    await viewer.load();
    expect(viewer.energyFlow).toBeNull();
    expect(viewer.cityGrid).toMatchObject({
      feeders: [
        { id: 'first', feeder: 1 },
        { id: 'second', feeder: 2 },
      ],
    });
    viewer.showSite('city');
    viewer.setNetworkFlow({
      exported: 1,
      cityLoad: 1,
      region: 0.6,
      dataCentre: 0,
      dataCentreLoad: 0,
    });
    draw();
    const route = internals(viewer).engine.content.children.find((c) => c.renderOrder === 11);
    expect(route?.visible).toBe(true);
    viewer.detach();
    expect(route?.visible).toBe(false);
    viewer.destroy();
    expect(viewer.cityGrid).toBeNull();
    expect(route?.parent).toBeNull();
  });

  function setupPanorama() {
    const m = jointManifest(PLANT);
    const root = m.rootAssemblies[0];
    if (!root) throw new Error('Missing root');
    const station = {
      camera: {
        position: { x: 40, y: 200, z: 200 },
        target: { x: 15, y: 8, z: 0 },
        verticalFovDegrees: 55,
      },
      bounds: { min: { x: -180, y: -5, z: -120 }, max: { x: 211, y: 80, z: 90 } },
    };
    const city = {
      camera: {
        position: { x: 1991, y: 810, z: 1784 },
        target: { x: 1685, y: 0, z: 92 },
        verticalFovDegrees: 55,
      },
      bounds: { min: { x: 749, y: -5, z: -756 }, max: { x: 2549, y: 430, z: 364 } },
    };
    const energyFlow = {
      cityId: 'city',
      unitCount: 10,
      netPowerPerUnitGw: 2,
      reserveUnits: 16,
      paths: [[[209, 18, -10]], [[209, 18, 52]]],
    };
    const cityGrid = {
      plantId: 'plant',
      paths: [
        [
          [-830, 8, 105],
          [-830, 3, 36],
        ],
      ],
    };
    const scene = setup({
      manifest: () => ({
        ...m,
        sites: { station, city },
        camera: station.camera,
        bounds: { min: { x: -180, y: -5, z: -756 }, max: city.bounds.max },
        rootAssemblies: [
          { ...root, properties: { energyFlow } },
          { ...root, id: 'intake', properties: { cityGrid } },
          { ...root, id: 'd02', properties: { feeder: 2, demandMw: 280 } },
          { ...root, id: 'd01', properties: { feeder: 1, demandMw: 200 } },
        ],
      }),
    });
    return { ...scene, station, city, energyFlow };
  }

  it('faces the owning site on first focus and preserves subsequent camera choices', async () => {
    const { viewer, camera } = setupPanorama();
    const { rig } = internals(viewer).engine;
    const direction = () => camera.position.clone().sub(rig.controls.target).normalize();
    const station = {
      kind: 'part' as const,
      id: 'bolt',
      bounds: { min: { x: 10, y: 1, z: 5 }, max: { x: 11, y: 2, z: 6 } },
    };
    const district = {
      kind: 'assembly' as const,
      id: 'd01',
      bounds: { min: { x: 899, y: 0, z: -610 }, max: { x: 999, y: 30, z: -510 } },
    };
    const plantDirection = new Vector3(25, 192, 200).normalize();
    const cityDirection = new Vector3(306, 810, 1692).normalize();
    await viewer.load();
    viewer.select(station);
    expect(viewer.focusSelection()).toBe(true);
    expect(direction().distanceTo(plantDirection)).toBeCloseTo(0);
    viewer.select(district);
    viewer.focusSelection();
    expect(direction().distanceTo(plantDirection)).toBeCloseTo(0);
    viewer.showOverview();
    viewer.focusSelection();
    expect(direction().distanceTo(cityDirection)).toBeCloseTo(0);
    viewer.showSite('plant');
    viewer.focusSelection();
    expect(direction().distanceTo(plantDirection)).toBeCloseTo(0);

    viewer.showOverview();
    rig.controls.dispatchEvent({ type: 'start' });
    camera.position.copy(rig.controls.target).add(new Vector3(0, 0, 500));
    viewer.focusSelection();
    expect(direction().z).toBeCloseTo(1);
    viewer.destroy();
  });

  it('uses one generation clock, restores the panorama and frames both original cameras', async () => {
    const { viewer, draw, camera, statuses, station, city, energyFlow } = setupPanorama();
    const { engine } = internals(viewer);
    await viewer.load();
    draw();
    expect(statuses.at(-1)?.phase).toBe('ready');
    expect(viewer.cityGrid).toBeNull();
    expect(viewer.energyFlow).toMatchObject({
      ...energyFlow,
      feeders: [
        { id: 'd01', feeder: 1, demandMw: 200 },
        { id: 'd02', feeder: 2, demandMw: 280 },
      ],
    });
    expect(viewer.energyFlow).not.toHaveProperty('plantId');
    const home = camera.position.clone();
    const changed = vi.spyOn(engine, 'contentChanged');
    engine.rig.resize(1650, 1000);
    viewer.showSite('plant');
    draw();
    expect(camera.position.distanceTo(new Vector3(40, 200, 200))).toBeCloseTo(0);
    expect(engine.rig.controls.target.distanceTo(new Vector3(15, 8, 0))).toBeCloseTo(0);
    expect(changed.mock.lastCall?.[0].max.x).toBe(station.bounds.max.x);
    expect(changed.mock.lastCall?.[1]?.max.x).toBe(city.bounds.max.x);
    viewer.showSite('grid');
    expect(engine.rig.controls.target.x).toBeGreaterThan(200);
    viewer.showSite('dataCentre');
    expect(engine.rig.controls.target.x).toBeGreaterThan(350);
    viewer.showSite('city');
    draw();
    expect(camera.position.distanceTo(new Vector3(1991, 810, 1784))).toBeCloseTo(0);
    expect(engine.rig.controls.target.distanceTo(new Vector3(1685, 0, 92))).toBeCloseTo(0);
    engine.rig.resize(WIDTH, HEIGHT);
    viewer.showSite('system');
    draw();
    expect(camera.position.distanceTo(home)).toBeCloseTo(0);
    viewer.showSite('city');
    viewer.showOverview();
    expect(camera.position.distanceTo(home)).toBeCloseTo(0);
    viewer.showSite('plant');
    viewer.detach();
    expect(camera.position.distanceTo(home)).toBeCloseTo(0);
    viewer.destroy();
    expect(viewer.energyFlow).toBeNull();
    expect(engine.content.children).toHaveLength(0);
  });

  it('shows the grid and the data centre beside a generating facility only', async () => {
    const m = jointManifest(PLANT);
    const energyFlow = {
      paths: [
        [
          [0, 0, 0],
          [50, 18, 0],
        ],
      ],
    };
    const { viewer } = setup({
      manifest: () => ({
        ...m,
        rootAssemblies: m.rootAssemblies.map((a) => ({ ...a, properties: { energyFlow } })),
      }),
    });
    const { engine } = internals(viewer);
    const { rig } = engine;
    const objects = engine.content.children.length;
    await viewer.load();
    const plantBytes = viewer.diagnostics.gpuBytes;
    viewer.setNetworkFlow({ exported: 1, region: 0.7, dataCentre: 0.25, dataCentreLoad: 1 });
    viewer.showSite('dataCentre');
    expect(rig.controls.target.x).toBeGreaterThan(250);
    const near = rig.controls.getDistance();
    viewer.showSite('system');
    expect(rig.controls.getDistance()).toBeGreaterThan(near);
    viewer.showSite('plant');
    expect(rig.controls.target.x).toBeLessThan(50);
    expect(plantBytes).toBeGreaterThan(0);
    viewer.destroy();
    expect(engine.content.children.length).toBeLessThanOrEqual(objects);

    const plain = setup();
    await plain.viewer.load();
    const before = internals(plain.viewer).engine.rig.controls.target.clone();
    plain.viewer.showSite('grid');
    expect(internals(plain.viewer).engine.rig.controls.target).toEqual(before);
    plain.viewer.destroy();
  });

  it('loads all 35 parts of the joint', async () => {
    const { viewer, statuses } = setup();
    await viewer.load();
    expect(statuses[0]).toMatchObject({ phase: 'loading', loadedParts: 0 });
    expect(statuses.at(-1)).toEqual({
      phase: 'ready',
      loadedParts: 35,
      totalParts: 35,
      failedParts: 0,
    });
    viewer.destroy();
  });

  it('places each bolt in a flange hole', async () => {
    const { viewer } = setup();
    await viewer.load();
    const origin = new Vector3(...JOINT_POSITION);
    BOLT_IDS.forEach((id, i) => {
      const hit = internals(viewer).view.findPart(id);
      const center =
        hit && internals(viewer).view.boundsOf(hit)?.getCenter(new Vector3()).sub(origin);
      expect(center?.x).toBeCloseTo(boltOffset(i).x, 6);
      expect(center?.z).toBeCloseTo(boltOffset(i).z, 6);
    });
    viewer.destroy();
  });

  it('identifies every bolt under the pointer, with its own probability', async () => {
    const { viewer, send, hovered, manifest, chunk } = setup();
    await viewer.load();
    BOLT_IDS.forEach((id, i) => {
      send('pointermove', boltHead(i));
      const hit = hovered();
      expect(hitId(hit)).toBe(id);
      expect(hit?.kind === 'part' && hit.part.instance.failureProbability.percent).toBe(
        BOLT_PERCENTAGES[i],
      );
    });
    expect(manifest).toHaveBeenCalledTimes(1);
    expect(chunk).toHaveBeenCalledTimes(1);
    viewer.destroy();
  });

  it('does not report a part in empty space inside its bounds', async () => {
    const { viewer, send, hovered, camera } = setup();
    await viewer.load();
    // Look straight down through the bore of both flanges and the gasket.
    const center = new Vector3(...JOINT_POSITION);
    camera.position.copy(center).add(new Vector3(0, 1, 0.0001));
    internals(viewer).engine.rig.controls.target.copy(center);
    internals(viewer).engine.requestRender();
    send('pointermove', center);
    send('pointermove', center);
    expect(hovered()).toBeNull();
    viewer.destroy();
  });

  it('updates the hover when the camera moves under a still pointer', async () => {
    const { viewer, send, hovered, draw } = setup();
    await viewer.load();
    send('pointermove', boltHead(0));
    expect(hitId(hovered())).toBe(BOLT_IDS[0]);
    viewer.select({ kind: 'part', id: BOLT_IDS[4] ?? '', bounds: null });
    viewer.focusSelection();
    draw();
    expect(hitId(hovered())).not.toBe(BOLT_IDS[0]);
    viewer.destroy();
  });

  it('looks for a still pointer in the right place after the canvas was resized', async () => {
    const { viewer, send, hovered, draw, lastPointer } = setup();
    await viewer.load();
    const { engine } = internals(viewer);
    send('pointermove', boltHead(0));
    expect(hitId(hovered())).toBe(BOLT_IDS[0]);
    const { clientX, clientY } = lastPointer();
    const resize = (left: number, width: number) => {
      engine.canvas.getBoundingClientRect = () => new DOMRect(left, 0, width, HEIGHT);
      engine.rig.resize(width, HEIGHT);
      engine.requestRender();
      draw();
      return hitId(hovered());
    };
    // Compare with a pointer that really moves to the same place.
    const still = resize(0, 780);
    engine.canvas.dispatchEvent(
      new PointerEvent('pointermove', { clientX, clientY, pointerType: 'mouse' }),
    );
    draw();
    expect(still).toBe(hitId(hovered()));
    expect(still).not.toBe(BOLT_IDS[0]);

    // A panel now covers the place of the pointer.
    expect(resize(clientX + 10, 700)).toBeUndefined();
    expect(resize(0, WIDTH)).toBe(BOLT_IDS[0]);
    viewer.destroy();
  });

  it('focuses what the first click of a double click hit, even if the canvas moved since', async () => {
    const { viewer, click, pins, draw, camera } = setup();
    await viewer.load();
    const { canvas } = internals(viewer).engine;
    click(boltHead(1));
    // The inspector opens, so the same place on the screen shows something else.
    canvas.getBoundingClientRect = () => new DOMRect(300, 0, WIDTH, HEIGHT);
    click(boltHead(1), { count: 2 });
    draw();
    expect(pins.map(hitId)).toEqual([BOLT_IDS[1]]);
    const { x, z } = boltOffset(1);
    const { target } = internals(viewer).engine.rig.controls;
    expect(target.x - JOINT_POSITION[0]).toBeCloseTo(x, 3);
    expect(target.z - JOINT_POSITION[2]).toBeCloseTo(z, 3);
    expect(camera.position.distanceTo(target)).toBeLessThan(0.3);
    viewer.destroy();
  });

  it('pins on click but not after a drag', async () => {
    const { viewer, click, pins } = setup();
    await viewer.load();
    click(boltHead(1), { offset: 40 });
    expect(pins).toHaveLength(0);
    click(boltHead(1), { offset: 1 });
    expect(pins.map(hitId)).toEqual([BOLT_IDS[1]]);
    viewer.destroy();
  });

  it('reports detail limits even when the displayed part count stays constant', async () => {
    const { viewer, statuses, draw } = setup();
    await viewer.load();
    const { streamer, engine } = internals(viewer);
    const limited = vi.spyOn(streamer, 'limited', 'get').mockReturnValue(true);
    engine.requestRender();
    draw();
    expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 35, limited: true });
    limited.mockRestore();
    engine.requestRender();
    draw();
    expect(statuses.at(-1)?.limited).toBeUndefined();
    expect(statuses.at(-1)?.loadedParts).toBe(35);
    viewer.destroy();
  });

  it('reports what is loaded and how long finding objects takes', async () => {
    const { viewer, send } = setup();
    await viewer.load();
    const empty = viewer.diagnostics;
    expect(empty).toMatchObject({ drawCalls: 7, triangles: 900, chunks: 1, parts: 35 });
    expect(empty.pickP95Ms).toBeNull();
    expect(empty.gpuBytes).toBeGreaterThan(empty.targetBytes);
    send('pointermove', boltHead(0));
    expect(viewer.diagnostics.pickP95Ms).toBeGreaterThanOrEqual(0);
    viewer.destroy();
  });

  it('includes the simpler and the detailed geometry in the memory, whichever is drawn', async () => {
    const { viewer } = setup();
    await viewer.load();
    const { view } = internals(viewer);
    const meshes = partMeshes(viewer);
    expect(meshes).toHaveLength(5);

    view.updateDetail(() => 0);
    const simpler = meshes.map(({ geometry }) => geometry);
    const whileSimpler = viewer.diagnostics;
    view.updateDetail(() => 100);
    const detailed = meshes.map(({ geometry }) => geometry);
    const whileDetailed = viewer.diagnostics;
    expect(new Set([...simpler, ...detailed]).size).toBe(10);

    const points = [...simpler, ...detailed].reduce(
      (sum, geometry) => sum + geometry.getAttribute('position').count,
      0,
    );
    // Every point has a position, a normal and a row.
    expect(whileSimpler.gpuBytes - whileSimpler.targetBytes).toBeGreaterThan(points * 7 * 4);
    const expected = whileSimpler.gpuBytes;
    expect(whileDetailed.gpuBytes).toBe(expected);
    view.updateDetail(() => 0);
    expect(viewer.diagnostics.gpuBytes).toBe(expected);
    viewer.destroy();
  });

  it('identifies the same bolt before and after its details are swapped', async () => {
    const { viewer } = setup();
    await viewer.load();
    const { view } = internals(viewer);
    const meshes = partMeshes(viewer);
    const down = new Vector3(0, -1, 0);
    const drawn = [0, 100, 0].map((size) => {
      view.updateDetail(() => size);
      BOLT_IDS.forEach((id, i) => {
        // Beside the axis, where triangles of the head meet.
        const above = boltHead(i).add(new Vector3(0.002, 1, 0.001));
        const hit = view.pick(new Raycaster(above, down));
        expect(hitId(hit)).toBe(id);
        expect(hit?.kind === 'part' && hit.part.instance.failureProbability.percent).toBe(
          BOLT_PERCENTAGES[i],
        );
      });
      return meshes.map(({ geometry }) => geometry.uuid);
    });
    expect(drawn[1]).not.toEqual(drawn[0]);
    expect(drawn[2]).toEqual(drawn[0]);
    viewer.destroy();
  });

  it('never changes instance colours or matrices for highlights', async () => {
    const { viewer, send } = setup();
    await viewer.load();
    const meshes = partMeshes(viewer);
    expect(meshes).toHaveLength(5);
    const versions = meshes.map(({ instanceMatrix }) => instanceMatrix.version);
    BOLT_IDS.forEach((_, i) => {
      send('pointermove', boltHead(i));
    });
    viewer.select({ kind: 'part', id: BOLT_IDS[0] ?? '', bounds: null });
    expect(meshes.map(({ instanceMatrix }) => instanceMatrix.version)).toEqual(versions);
    expect(meshes.every(({ instanceColor }) => instanceColor === null)).toBe(true);
    viewer.destroy();
  });

  it('shows the assembly as a box until its parts are loaded', async () => {
    let deliver: (chunk: SceneChunk) => void = () => undefined;
    const { viewer, send, hovered } = setup({
      chunk: () => new Promise<SceneChunk>((resolve) => (deliver = resolve)),
    });
    const loaded = viewer.load();
    await new Promise((resolve) => setTimeout(resolve));
    send('pointermove', new Vector3(...JOINT_POSITION));
    expect(hovered()).toMatchObject({ kind: 'assembly', id: JOINT_ID });

    deliver(jointChunk(PLANT));
    await loaded;
    send('pointermove', boltHead(0));
    expect(hovered()?.kind).toBe('part');
    viewer.destroy();
  });

  it('culls only the shadow of an offscreen L2 chunk and restores it before drawing', async () => {
    const data = jointChunk(PLANT);
    const root = { ...data.chunk, level: 'L2' as const };
    const { viewer, chunk, send, draw, hovered, camera } = setup({
      manifest: () => ({ ...jointManifest(PLANT), rootChunks: [root] }),
      chunk: () => ({ ...data, chunk: root }),
    });
    const { engine, view, streamer } = internals(viewer);
    await viewer.load();
    const [joint] = streamer.loadedChunks;
    if (!joint) throw new Error('Missing joint');
    const pan = (offset: number) => {
      camera.position.x += offset;
      engine.rig.controls.target.x += offset;
      engine.requestRender();
      draw();
    };
    // The first map is still pending. Pan away while the joint stays large enough to keep.
    pan(1.4);
    expect(joint.object.castShadow).toBe(false);
    expect(joint.object.visible).toBe(true);
    expect(view.partCount).toBe(35);
    const { shadowMap } = (engine as unknown as { renderer: WebGLRenderer }).renderer;
    shadowMap.needsUpdate = false; // The fake renderer does not clear this after drawing.
    pan(-1.4);
    expect(shadowMap.needsUpdate).toBe(true);
    expect(joint.object.castShadow).toBe(true);
    send('pointermove', boltHead(0));
    expect(hovered()?.id).toBe(BOLT_IDS[0]);
    expect(chunk).toHaveBeenCalledOnce();
    pan(1.4);
    expect(joint.object.castShadow).toBe(false);
    viewer.destroy();
    expect(view.shadowCasters.size).toBe(0);
    expect(joint.object.castShadow).toBe(true);
    expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('tracks proxy shadow damage only while the layer is active', () => {
    const { viewer } = setup();
    const { view } = internals(viewer);
    const { changes } = view.shadowCasters;
    const manifest = jointManifest(PLANT);
    const layer = new ProxyLayer(
      { ...manifest, assemblies: manifest.rootAssemblies },
      new MaterialRegistry(),
    );
    view.addProxies(layer);
    const bounds = layer.find(JOINT_ID)?.bounds;
    expect([...changes]).toEqual([bounds]);
    changes.clear();
    layer.setVisible(JOINT_ID, true);
    expect(changes.size).toBe(0);
    layer.setVisible(JOINT_ID, false);
    expect([...changes]).toEqual([bounds]);
    changes.clear();
    layer.setVisible(JOINT_ID, true);
    expect([...changes]).toEqual([bounds]);
    changes.clear();
    view.removeProxies(layer);
    expect([...changes]).toEqual([bounds]);
    changes.clear();
    layer.setVisible(JOINT_ID, false);
    expect(changes.size).toBe(0);
    layer.dispose();
    viewer.destroy();
  });

  it('culls a distant batch in an active L2 chunk and restores only original casters', async () => {
    const data = structuredClone(jointChunk(PLANT));
    const gasket = data.instances.find(({ instanceCode }) => instanceCode === 'J-101-G01');
    if (!gasket) throw new Error('Missing gasket');
    gasket.worldMatrix[12] = 0.5;
    data.chunk.bounds.min.x = 0.4;
    data.chunk.level = 'L2';
    const { viewer, draw, send, hovered } = setup({
      manifest: () => ({
        ...jointManifest(PLANT),
        bounds: data.chunk.bounds,
        rootChunks: [data.chunk],
      }),
      chunk: () => data,
    });
    await viewer.load();
    const { view, streamer } = internals(viewer);
    const [joint] = streamer.loadedChunks;
    if (!joint) throw new Error('Missing joint');
    const distant = joint.batches.find((batch) => batch.parts[0]?.instance.id === gasket.id)
      ?.meshes[0];
    const flange = joint.batches[0]?.meshes[0];
    if (!distant || !flange) throw new Error('Missing meshes');
    draw();
    const boxes = internals(viewer)
      .engine.content.children.flatMap((group) => group.children)
      .find((child) => child instanceof BoxMesh);
    expect(boxes).toMatchObject({ onBeforeShadow: view.shadowCasters.beforeShadow });
    expect(joint.object).toMatchObject({ onBeforeShadow: view.shadowCasters.beforeShadow });
    expect(joint.object.castShadow).toBe(true);
    expect(flange.castShadow).toBe(true);
    expect(distant.castShadow).toBe(false);
    expect(view.findPart(gasket.id)?.id).toBe(gasket.id);
    send('pointermove', boltHead(0));
    expect(hovered()?.id).toBe(BOLT_IDS[0]);

    const { changes } = view.shadowCasters;
    const bounds = view.shadowCasters.get(joint.object)?.bounds;
    expect(changes.size).toBe(0);
    view.removeChunks([joint]);
    expect([...changes]).toEqual([bounds]);
    expect(Object.hasOwn(joint.object, 'onBeforeShadow')).toBe(false);
    changes.clear();
    expect(distant.castShadow).toBe(true);
    // A non-caster must stay that way across removal and reuse.
    flange.castShadow = false;
    view.addChunks([joint]);
    expect(changes.size).toBe(1);
    view.removeChunks([joint]);
    expect(flange.castShadow).toBe(false);
    distant.boundingBox = null;
    view.addChunks([joint]);
    expect(view.shadowCasters.size).toBe(0);
    expect(view.shadowCasters.unbounded).toBe(true);
    viewer.destroy();
    expect(changes.size).toBe(0);
    expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('draws additive fasteners without refreshing shadows or losing their hover targets', async () => {
    const data = jointChunk(PLANT);
    const root = { ...data.chunk, level: 'L2' as const, instanceCount: 0, geometricErrorM: 0.07 };
    const detail = { ...data.chunk, id: 'fasteners' };
    let first = true;
    const { viewer, send, hovered, statuses } = setup({
      manifest: () => ({ ...jointManifest(PLANT), rootChunks: [root] }),
      chunk: () => {
        if (!first) return { ...data, chunk: detail };
        first = false;
        return { ...data, chunk: root, instances: [], children: [detail] };
      },
    });
    const { engine } = internals(viewer);
    const changed = vi.spyOn(engine, 'contentChanged');
    await viewer.load();
    // Initial lighting and replacement of the root box each need a shadow pass.
    expect(changed).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 35 });
    send('pointermove', boltHead(0));
    expect(hovered()?.id).toBe(BOLT_IDS[0]);
    viewer.destroy();
    expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it.each([
    { changes: 1, expected: 'ready' },
    { changes: 4, expected: 'failed' },
  ])(
    'cancels obsolete first-load requests and reaches $expected after $changes changes',
    async ({ changes, expected }) => {
      let revision = 0;
      const pending: AbortSignal[] = [];
      const { viewer, manifest, draw } = setup({
        manifest: () => {
          const scene = jointManifest(PLANT, ++revision);
          if (revision > changes) return scene;
          const [root] = scene.rootChunks;
          if (!root) throw new Error('Missing joint root');
          // A separate group has its own request and does not share the failed signal.
          const blocked = { ...root, id: 'blocked', assemblyId: 'other' };
          return { ...scene, rootChunks: [root, blocked] };
        },
        chunk: (id, version, signal) => {
          if (id === 'blocked') {
            pending.push(signal);
            return new Promise<SceneChunk>((_, reject) => {
              signal.addEventListener(
                'abort',
                () => {
                  reject(new Error('Aborted'));
                },
                { once: true },
              );
            });
          }
          if (version <= changes) throw new StaleSceneError();
          return jointChunk(PLANT, version);
        },
      });
      const loading = viewer.load();
      try {
        await vi.waitFor(() => {
          expect(viewer.phase).toBe(expected);
        });
        await loading;
        draw();
        expect(pending).toHaveLength(changes);
        expect(pending.every((signal) => signal.aborted)).toBe(true);
        expect(manifest).toHaveBeenCalledTimes(Math.min(4, changes + 1));
        expect(viewer.sceneRevision).toBe(expected === 'ready' ? 2 : null);
        expect(internals(viewer).streamer.busy).toBe(false);
        if (expected === 'failed') {
          expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
          expect(internals(viewer).streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
        }
      } finally {
        viewer.destroy();
        await loading;
      }
    },
  );

  it('ignores a late stale manifest after a newer load has settled', async () => {
    let fail: () => void = () => undefined;
    const old = new Promise<SceneManifest>((_, reject) => {
      fail = () => {
        reject(new StaleSceneError());
      };
    });
    const manifests = vi
      .fn(() => Promise.resolve(jointManifest(PLANT, 2)))
      .mockReturnValueOnce(old);
    const { viewer, statuses, manifest } = setup({
      manifest: manifests,
      chunk: () => jointChunk(PLANT, 2),
    });
    const obsolete = viewer.load();
    await Promise.resolve();
    await viewer.load();
    const count = statuses.length;
    fail();
    await obsolete;
    expect(manifest).toHaveBeenCalledTimes(2);
    expect(viewer.sceneRevision).toBe(2);
    expect(viewer.phase).toBe('ready');
    expect(statuses).toHaveLength(count);
    viewer.destroy();
  });

  it('refreshes a ready overview when the first zoom reveals a stale chunk', async () => {
    let revision = 0;
    const { viewer, chunk, draw } = setup({
      manifest: () => {
        const scene = jointManifest(PLANT, ++revision);
        return { ...scene, camera: { ...scene.camera, position: { x: 25, y: 40, z: 30 } } };
      },
      chunk: (_, version) => {
        if (version === 1) throw new StaleSceneError();
        return jointChunk(PLANT, version);
      },
    });
    await viewer.load();
    expect(viewer.phase).toBe('ready');
    expect(chunk).not.toHaveBeenCalled();
    viewer.select({ kind: 'assembly', id: JOINT_ID, bounds: jointManifest(PLANT).bounds });
    expect(viewer.focusSelection()).toBe(true);
    draw();
    await vi.waitFor(() => {
      expect(viewer.sceneRevision).toBe(2);
      expect(viewer.phase).toBe('ready');
    });
    expect(chunk).toHaveBeenCalledTimes(2);
    viewer.destroy();
  });

  it('starts again when the scene revision changed', async () => {
    let revision = 1;
    const { viewer, statuses, manifest } = setup({
      manifest: () => jointManifest(PLANT, revision),
      chunk: () => {
        if (revision === 1) {
          revision++;
          throw new StaleSceneError();
        }
        return jointChunk(PLANT, revision);
      },
    });
    await viewer.load();
    expect(manifest).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 35 });
    viewer.destroy();
  });

  it('gives up when the scene revision keeps changing', async () => {
    let stale = true;
    const { viewer, statuses, manifest, draw } = setup({
      chunk: () => {
        if (stale) throw new StaleSceneError();
        return jointChunk(PLANT);
      },
    });
    await viewer.load();
    expect(manifest).toHaveBeenCalledTimes(4);
    expect(statuses.at(-1)?.phase).toBe('failed');

    // Drawing further frames must not start again. Only the user can.
    draw();
    await new Promise((resolve) => setTimeout(resolve));
    expect(manifest).toHaveBeenCalledTimes(4);
    expect(statuses.at(-1)?.phase).toBe('failed');
    stale = false;
    viewer.retry();
    await vi.waitFor(() => {
      expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 35 });
    });
    viewer.destroy();
  });

  it('reports a failed request and can load again', async () => {
    let fail = true;
    const { viewer, statuses } = setup({
      chunk: () => {
        if (fail) throw new Error('offline');
        return jointChunk(PLANT);
      },
    });
    await viewer.load();
    expect(statuses.at(-1)).toMatchObject({ phase: 'failed', error: new Error('offline') });
    fail = false;
    await viewer.load();
    expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 35 });
    viewer.destroy();
  });

  it('draws the other parts when one geometry is unknown', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const chunk = structuredClone(jointChunk(PLANT));
    for (const definition of Object.values(chunk.definitions)) {
      if (definition.code === 'WA-M16') {
        definition.geometry = { type: 'GENERATED', generator: 'none', version: 1, parameters: {} };
      }
    }
    const { viewer, statuses } = setup({ chunk: () => chunk });
    await viewer.load();
    expect(statuses.at(-1)).toMatchObject({ phase: 'ready', loadedParts: 19, failedParts: 16 });
    expect(report).toHaveBeenCalledTimes(1);
    report.mockRestore();
    viewer.destroy();
  });

  it('releases every resource when destroyed, also while loading', async () => {
    const complete = setup();
    await complete.viewer.load();
    // Two geometries for each of the five definitions, with and without small details.
    expect(complete.viewer.resourceCounts).toEqual({ geometries: 10, materials: 3 });
    complete.viewer.destroy();
    expect(complete.viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });

    const interrupted = setup();
    const loading = interrupted.viewer.load();
    interrupted.viewer.destroy();
    await loading;
    expect(interrupted.viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
    expect(interrupted.statuses.at(-1)?.phase).toBe('loading');
  });

  it('keeps the upper flange upside down, facing the gasket', async () => {
    const { viewer } = setup();
    await viewer.load();
    const upper = jointChunk(PLANT).instances.find((part) => part.instanceCode === 'J-101-F02');
    const axis = new Vector3(0, 1, 0).transformDirection(
      new Matrix4().fromArray(upper?.worldMatrix ?? []),
    );
    expect(axis.y).toBeCloseTo(-1);
    viewer.destroy();
  });

  it('marks a part that was selected before it was loaded', async () => {
    const { viewer } = setup();
    viewer.select({ kind: 'part', id: BOLT_IDS[3] ?? '', bounds: null });
    expect(viewer.focusSelection()).toBe(false);
    await viewer.load();
    expect(viewer.focusSelection()).toBe(true);
    const marked = () => marks(viewer).length > 0;
    expect(marked()).toBe(true);
    viewer.select(null);
    expect(marked()).toBe(false);
    viewer.destroy();
  });

  it('returns to an unmarked overview when it is taken out of the page', async () => {
    const { viewer, container, statuses, camera, send, hovered, draw } = setup();
    await viewer.load();
    draw();
    const overview = camera.position.clone();
    viewer.select({ kind: 'part', id: BOLT_IDS[4] ?? '', bounds: null });
    viewer.focusSelection();
    send('pointermove', boltHead(4));
    expect(hovered()).not.toBeNull();
    expect(camera.position.distanceTo(overview)).toBeGreaterThan(0.1);

    viewer.detach();
    draw();
    expect(container.childElementCount).toBe(0);
    expect(camera.position.distanceTo(overview)).toBeCloseTo(0);
    expect(hovered()).toBeNull();
    expect(marks(viewer)).toEqual([]);

    // A new page learns at once that everything is there.
    const [latest] = statuses.splice(0).slice(-1);
    viewer.listen({
      onStatus: (status) => statuses.push(status),
      onHover: () => undefined,
      onPin: () => undefined,
      onContextChange: () => undefined,
    });
    viewer.attach(container);
    expect(statuses).toEqual([latest]);
    expect(latest?.phase).toBe('ready');
    expect(container.childElementCount).toBe(1);
    viewer.destroy();
  });

  it('rejects a late speculative manifest older than the protected plant read', async () => {
    let revision = 1;
    const { viewer, container, manifest, chunk } = setup({
      manifest: () => jointManifest(PLANT, revision++),
      chunk: () => jointChunk(PLANT, 2),
    });
    const waiting = viewer.load();
    viewer.attach(container, 2);
    expect(viewer.canPause).toBe(false);
    await waiting;
    expect(viewer.sceneRevision).toBe(2);
    expect(manifest).toHaveBeenCalledTimes(2);
    expect(chunk).toHaveBeenCalledOnce();
    viewer.destroy();
  });

  it('keeps only a healthy context for a later visit', async () => {
    const { viewer, container } = setup();
    await viewer.load();
    expect(viewer.canPause).toBe(true);
    container
      .querySelector('canvas')
      ?.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(viewer.canPause).toBe(false);
    viewer.destroy();
  });

  it('keeps the manifest revision available until the resident scene is destroyed', async () => {
    const { viewer } = setup({
      manifest: () => jointManifest(PLANT, 7),
      chunk: () => jointChunk(PLANT, 7),
    });
    expect(viewer.sceneRevision).toBeNull();
    await viewer.load();
    viewer.detach();
    expect(viewer.sceneRevision).toBe(7);
    viewer.destroy();
    expect(viewer.sceneRevision).toBeNull();
    expect(viewer.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('focuses an assembly by its bounds and lists its loaded parts', async () => {
    const { viewer } = setup();
    await viewer.load();
    viewer.select({ kind: 'assembly', id: JOINT_ID, bounds: jointManifest(PLANT).bounds });
    expect(viewer.focusSelection()).toBe(true);
    expect(viewer.partsOf(JOINT_ID)).toHaveLength(35);
    expect(viewer.partsOf(JOINT_ID)[0]?.instance.instanceCode).toBe('J-101-B01');
    expect(viewer.partsOf('other')).toHaveLength(0);
    viewer.destroy();
  });

  it('removes the tint of a box that is replaced under the pointer', async () => {
    let deliver: (chunk: SceneChunk) => void = () => undefined;
    const { viewer, send, draw, hovered } = setup({
      chunk: () => new Promise<SceneChunk>((resolve) => (deliver = resolve)),
    });
    const tints = () => {
      let count = 0;
      internals(viewer).engine.content.traverse((object) => {
        if (object instanceof Mesh && object.material instanceof MeshBasicMaterial) count++;
      });
      return count;
    };
    const loaded = viewer.load();
    await new Promise((resolve) => setTimeout(resolve));
    // A corner of the box, where the round flange leaves empty space.
    send('pointermove', new Vector3(1.895, 1.034, -2.895));
    expect(hovered()?.kind).toBe('assembly');
    expect(tints()).toBe(1);
    deliver(jointChunk(PLANT));
    await loaded;
    draw();
    expect(hovered()).toBeNull();
    expect(tints()).toBe(0);
    viewer.destroy();
  });
});
