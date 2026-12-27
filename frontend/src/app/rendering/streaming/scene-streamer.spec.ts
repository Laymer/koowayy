import { Box3, Group, PerspectiveCamera, Vector3 } from 'three';
import { SceneChunk } from '../../core/contracts/api';
import { GeometryCache } from '../geometry/geometry-cache';
import { ProceduralGeometryProvider } from '../geometry/generators';
import { MaterialRegistry } from '../materials/material-registry';
import { BoxMesh } from '../scene/box-mesh';
import { ChunkView } from '../scene/chunk-view';
import { CombinedMesh } from '../scene/combined-mesh';
import { SceneView } from '../scene/scene-view';
import {
  fastenerChunkId,
  jointChunkId,
  stationJointPosition,
  StationScene,
  systemChunkId,
  systemId,
} from '../testing/station-scene';
import { StaleSceneError } from './scene-source';
import { SceneStreamer } from './scene-streamer';
import { Visibility } from './visibility';

const HEIGHT = 800;
const SIZE = { systems: 3, jointsPerSystem: 4 };
const JOINT_PARTS = 3;
const FASTENERS = 32;
const MAX_GPU = 512 * 2 ** 20;
const PENDING = 256 * 1024;

interface Request {
  readonly id: string;
  readonly signal: AbortSignal;
  readonly answer: (change?: (chunk: SceneChunk) => SceneChunk) => Promise<void>;
  readonly fail: (error?: Error) => Promise<void>;
}

function setup({
  size = SIZE,
  maxLoadedParts = 100_000,
  ignoreAbort = false,
  fixedBytes = (): number => 0,
} = {}) {
  const station = new StationScene('plant', size);
  const geometries = new GeometryCache([new ProceduralGeometryProvider()]);
  const materials = new MaterialRegistry();
  const parent = new Group();
  const view = new SceneView(parent, { hover: '#fff', selection: '#fff' });
  const camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  const open: Request[] = [];
  const requested: string[] = [];
  let mostOpen = 0;

  const streamer = new SceneStreamer({
    source: {
      manifest: () => Promise.reject(new Error('unused')),
      model: () => Promise.reject(new Error('unused')),
      chunk: (id, _revision, signal) =>
        new Promise<SceneChunk>((resolve, reject) => {
          const abort = () => {
            open.splice(open.indexOf(request), 1);
            reject(new Error('aborted'));
          };
          const finish = async (action: () => void) => {
            signal.removeEventListener('abort', abort);
            open.splice(open.indexOf(request), 1);
            action();
            await flush();
          };
          const request: Request = {
            id,
            signal,
            answer: (change) =>
              finish(() => {
                const chunk = station.chunk(id);
                if (chunk) resolve(change ? change(chunk) : chunk);
                else reject(new Error(`Unknown chunk ${id}`));
              }),
            fail: (error = new Error('offline')) =>
              finish(() => {
                reject(error);
              }),
          };
          if (!ignoreAbort) signal.addEventListener('abort', abort);
          open.push(request);
          requested.push(id);
          mostOpen = Math.max(mostOpen, open.length);
        }),
    },
    view,
    resources: { geometries, materials },
    maxLoadedParts,
    fixedBytes,
    onProgress: () => {
      update();
    },
  });
  const update = () => streamer.update(camera, HEIGHT);
  const look = async (target: Vector3, distance: number) => {
    camera.position.copy(target).add(new Vector3(0, distance, 0.001));
    camera.lookAt(target);
    update();
    await flush();
  };
  /** Answers all requests, including the ones that follow from the answers. */
  const settle = async () => {
    for (let next = open[0]; next; next = open[0]) await next.answer();
  };
  /** Visible boxes and part batches. */
  const visible = () => {
    let boxes = 0;
    let chunks = 0;
    view.beforeDrawing();
    parent.traverse((object) => {
      if (object instanceof BoxMesh && object.visible) boxes += object.geometry.instanceCount;
      if (object instanceof CombinedMesh) chunks++;
    });
    const shown = streamer.loadedChunks.filter(({ object }) => object.parent !== null);
    expect(chunks).toBe(shown.length);
    const parts = shown
      .flatMap(({ batches }) => batches)
      .reduce((sum, batch) => sum + batch.parts.length, 0);
    return { boxes, parts };
  };
  streamer.open(station.manifest());
  return {
    ...{ streamer, station, view, camera, open, requested, update, look, settle, visible },
    ...{ geometries, materials, mostOpen: () => mostOpen },
  };
}

/** Lets promises continue, including those of geometry generation. */
const flush = () => new Promise((resolve) => setTimeout(resolve));
const joint = (system: number, index: number, size = SIZE) => {
  const { x, y, z } = stationJointPosition(size, system, index);
  return new Vector3(x, y, z);
};

/** One assembly with more physical chunks than available slots, all behind a single box. */
function siblings(ignoreAbort = false, fixedBytes = (): number => 0) {
  const size = { systems: 1, jointsPerSystem: 8 };
  const scene = setup({ size, ignoreAbort, fixedBytes });
  const { station, streamer } = scene;
  const root = station.chunk(systemChunkId(0));
  if (!root) throw new Error('Missing system');
  const chunks = root.children.map((child) => ({ ...child, assemblyId: systemId(0) }));
  const original = station.chunk.bind(station);
  vi.spyOn(station, 'chunk').mockImplementation((id) => {
    const data = original(id);
    const chunk = chunks.find((entry) => entry.id === id);
    return data && chunk ? { ...data, chunk, children: [] } : undefined;
  });
  streamer.open({ ...station.manifest(), rootChunks: chunks });
  return { ...scene, chunks, target: joint(0, 0, size) };
}

describe('SceneStreamer', () => {
  it('requests nothing while every system looks small', async () => {
    const { look, open, visible, streamer } = setup();
    await look(joint(1, 0), 400);
    expect(open).toHaveLength(0);
    expect(streamer.busy).toBe(false);
    expect(visible()).toEqual({ boxes: 3, parts: 0 });
  });

  it('skips unchanged frames and visits only the finished subtree at a fixed camera', async () => {
    const { look, camera, view, open, streamer, update, settle } = setup();
    const visibility = vi.spyOn(Visibility.prototype, 'isInView');
    const detail = vi.spyOn(view, 'updateDetail');
    try {
      await look(joint(1, 0), 0.6);
      expect(visibility).toHaveBeenCalledTimes(SIZE.systems);
      expect(detail).toHaveBeenCalledOnce();
      camera.near = 0.05;
      camera.far = 5000;
      camera.updateProjectionMatrix();
      expect(update()).toBe(false);
      expect(visibility).toHaveBeenCalledTimes(SIZE.systems);
      expect(detail).toHaveBeenCalledOnce();

      visibility.mockClear();
      await open[0]?.answer();
      expect(visibility).toHaveBeenCalledTimes(1 + SIZE.jointsPerSystem);
      expect(detail.mock.lastCall?.[1]).toEqual(streamer.loadedChunks);
      visibility.mockClear();
      await open[0]?.answer();
      expect(visibility).toHaveBeenCalledTimes(2);
      expect(detail.mock.lastCall?.[1]).toEqual(streamer.loadedChunks.slice(1));
      await settle();
      expect(view.partCount).toBe(JOINT_PARTS + FASTENERS);
      visibility.mockClear();
      detail.mockClear();
      expect(update()).toBe(false);
      expect(visibility).not.toHaveBeenCalled();
      expect(detail).not.toHaveBeenCalled();

      camera.rotateZ(0.1);
      update();
      camera.aspect = 1.1;
      update();
      camera.fov = 46;
      update();
      streamer.update(camera, HEIGHT + 1);
      expect(detail).toHaveBeenCalledTimes(4);
      expect(detail.mock.lastCall?.[1]).toBeUndefined();
      expect(streamer.busy).toBe(false);
    } finally {
      visibility.mockRestore();
      streamer.close();
    }
  });

  it('counts geometry failures only while their chunks are shown', async () => {
    const { look, open, view, streamer } = setup();
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await look(joint(1, 0), 0.6);
      await open[0]?.answer();
      await open[0]?.answer((chunk) => ({ ...chunk, definitions: {} }));
      expect(view.failedParts).toBe(JOINT_PARTS);
      view.addChunks(streamer.loadedChunks);
      expect(view.failedParts).toBe(JOINT_PARTS);
      await look(joint(1, 0), 400);
      view.removeChunks(streamer.loadedChunks);
      expect(view.failedParts).toBe(0);
      await look(joint(1, 0), 0.6);
      expect(view.failedParts).toBe(JOINT_PARTS);
    } finally {
      report.mockRestore();
      streamer.close();
    }
    expect(view.failedParts).toBe(0);
  });

  it('refines step by step from a system to its fasteners', async () => {
    const { look, settle, requested, visible, view } = setup();
    await look(joint(1, 0), 6);
    await settle();
    expect(requested).toEqual([systemChunkId(1)]);
    expect(visible()).toEqual({ boxes: 2 + 4, parts: 0 });

    await look(joint(1, 0), 0.6);
    await settle();
    expect(requested).toEqual([systemChunkId(1), jointChunkId(1, 0), fastenerChunkId(1, 0)]);
    expect(visible()).toEqual({ boxes: 2 + 3, parts: JOINT_PARTS + FASTENERS });
    expect(view.partCount).toBe(JOINT_PARTS + FASTENERS);
  });

  it('reuses shadows only for additive detail and preserves a simultaneous caster change', async () => {
    const { look, open, streamer, visible } = setup();
    const target = joint(1, 0);
    await look(target, 0.6);
    await open[0]?.answer();
    expect(streamer.shadowsChanged).toBe(true);
    // Keep the joint in view as its fasteners cross their size threshold.
    await open[0]?.answer((data) => ({
      ...data,
      chunk: { ...data.chunk, geometricErrorM: 0.003 },
    }));
    expect(streamer.shadowsChanged).toBe(true);
    expect(visible().parts).toBe(JOINT_PARTS);
    await look(target, 0.3);
    await open[0]?.answer();
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    expect(streamer.shadowsChanged).toBe(false);
    await look(target, 0.6);
    expect(visible().parts).toBe(JOINT_PARTS);
    expect(streamer.shadowsChanged).toBe(false);

    await look(target, 400);
    expect(streamer.shadowsChanged).toBe(true);
    await look(target, 0.3);
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    expect(streamer.shadowsChanged).toBe(true);

    // A future shadow-casting L4 mesh would also invalidate the map.
    const detail = streamer.loadedChunks.find(({ chunk }) => chunk.chunk.level === 'L4');
    if (!detail) throw new Error('Missing fasteners');
    detail.object.castShadow = true;
    await look(target, 0.6);
    expect(streamer.shadowsChanged).toBe(true);
    streamer.close();
  });

  it('refreshes shared box shadows when a root without its own proxy appears or leaves', async () => {
    const { look, settle, streamer, station, visible } = setup({ maxLoadedParts: FASTENERS - 1 });
    const detail = station.chunk(fastenerChunkId(1, 0));
    if (!detail) throw new Error('Missing fastener chunk');
    // Only the shared system boxes cast shadows. Neither the L4 root nor its parts do.
    streamer.open({ ...station.manifest(), rootChunks: [detail.chunk] });
    await look(joint(1, 0), 0.6);
    expect(visible().boxes).toBe(SIZE.systems);
    await settle();
    expect(visible()).toEqual({ boxes: 0, parts: FASTENERS });
    expect(streamer.shadowsChanged).toBe(true);
    await look(joint(0, 0), 0.6);
    expect(visible()).toEqual({ boxes: SIZE.systems, parts: 0 });
    expect(streamer.shadowsChanged).toBe(true);
    streamer.close();
  });

  it('redraws shadows when an additive chunk brings its own boxes', async () => {
    const { look, open, streamer, station } = setup();
    await look(joint(1, 0), 0.6);
    await open[0]?.answer();
    await open[0]?.answer();
    const other = station.manifest();
    await open[0]?.answer((data) => ({
      ...data,
      proxies: other.proxies,
      assemblies: other.rootAssemblies,
    }));
    expect(streamer.shadowsChanged).toBe(true);
    streamer.close();
  });

  it('shows the box until everything that replaces it is ready', async () => {
    const { look, open, visible } = setup();
    await look(joint(0, 0), 6);
    expect(visible().boxes).toBe(3);
    await open[0]?.answer();
    expect(visible().boxes).toBe(2 + 4);
  });

  it('hides the boxes of systems whose parts come with another system', async () => {
    // One root chunk has the parts of every system, but there is a box for each system.
    const { look, settle, streamer, station, visible } = setup();
    const manifest = station.manifest();
    streamer.open({ ...manifest, rootChunks: manifest.rootChunks.slice(1, 2) });
    await look(joint(1, 0), 400);
    expect(visible().boxes).toBe(3);
    await look(joint(1, 0), 6);
    expect(visible().boxes).toBe(3);
    await settle();
    expect(visible().boxes).toBe(4);
    await look(joint(1, 0), 400);
    expect(visible().boxes).toBe(3);
  });

  it('never has more than four open requests and starts with the centre', async () => {
    const size = { systems: 1, jointsPerSystem: 25 };
    const { look, open, requested, settle, mostOpen } = setup({ size });
    const center = joint(0, 12, size);
    await look(center, 1.3);
    await settle();
    expect(requested[1]).toBe(jointChunkId(0, 12));
    expect(mostOpen()).toBe(4);
    expect(open).toHaveLength(0);
    expect(new Set(requested).size).toBe(requested.length);
  });

  it('cancels requests that the camera no longer needs', async () => {
    const { look, open, requested, settle, view } = setup();
    await look(joint(0, 0), 6);
    const [request] = open;
    await look(joint(2, 0), 6);
    expect(request?.signal.aborted).toBe(true);
    expect(open.map(({ id }) => id)).toEqual([systemChunkId(2)]);
    await settle();

    // The cancelled chunk can be requested again.
    await look(joint(0, 0), 6);
    await settle();
    expect(requested.filter((id) => id === systemChunkId(0))).toHaveLength(2);
    expect(view.partCount).toBe(0);
  });

  it('ignores the answer to a cancelled request', async () => {
    const { look, open, streamer, visible, station } = setup({ ignoreAbort: true });
    await look(joint(0, 0), 6);
    const [request] = open;
    streamer.close();
    await request?.answer();
    streamer.open(station.manifest());
    expect(visible()).toEqual({ boxes: 3, parts: 0 });
    expect(streamer.error).toBeNull();
  });

  it('publishes siblings together in manifest order even after repeated camera updates', async () => {
    const { look, open, visible, target, streamer, requested, chunks, mostOpen, settle } =
      siblings();
    await look(target, 6);
    expect(open).toHaveLength(4);
    await open[2]?.answer();
    await look(target, 5);
    while (open.length > 1) await open[1]?.answer();
    expect(streamer.busy).toBe(true);
    expect(visible()).toEqual({ boxes: 1, parts: 0 });
    await settle();
    expect(streamer.busy).toBe(false);
    expect(mostOpen()).toBe(4);
    expect(requested).toEqual(chunks.map(({ id }) => id));
    expect(streamer.loadedChunks.map(({ chunk }) => chunk.chunk.id)).toEqual(requested);
    expect(visible()).toEqual({ boxes: 0, parts: JOINT_PARTS * chunks.length });
    streamer.close();
  });

  it('keeps cancelled slots occupied until a slow source settles and rejects its late results', async () => {
    const { look, open, requested, target, streamer, settle, chunks, mostOpen, visible } =
      siblings(true);
    await look(target, 6);
    const previous = [...open];
    await look(target, 400);
    expect(previous.every(({ signal }) => signal.aborted)).toBe(true);
    expect(streamer.busy).toBe(false);
    await look(target, 6);
    expect(streamer.busy).toBe(true);
    expect(requested).toHaveLength(4);
    await previous[0]?.fail(new StaleSceneError());
    expect(requested).toHaveLength(5);
    expect(streamer.error).toBeNull();
    await settle();
    expect(mostOpen()).toBe(4);
    expect(requested.slice(4)).toEqual(chunks.map(({ id }) => id));
    expect(visible()).toEqual({ boxes: 0, parts: JOINT_PARTS * chunks.length });
    streamer.close();
  });

  it('holds a slot during geometry creation and releases the late result after cancellation', async () => {
    const { look, open, requested, target, streamer, geometries, materials } = siblings();
    const create = ChunkView.create.bind(ChunkView);
    let resume: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const spy = vi.spyOn(ChunkView, 'create').mockImplementationOnce(async (...args) => {
      const view = await create(...args);
      await pending;
      return view;
    });
    try {
      await look(target, 6);
      await open[0]?.answer();
      expect(geometries.size).toBeGreaterThan(0);
      expect(requested).toHaveLength(4);
      expect(open).toHaveLength(3);
      streamer.close();
      resume();
      await flush();
      expect(requested).toHaveLength(4);
      expect(geometries.size).toBe(0);
      expect(materials.size).toBe(0);
      expect(streamer.error).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('aborts unfinished siblings, discards staged geometry on failure and retries together', async () => {
    const { look, open, requested, visible, target, streamer, geometries, settle, chunks } =
      siblings();
    await look(target, 6);
    await open[2]?.answer();
    expect(geometries.size).toBeGreaterThan(0);
    await open[0]?.fail();
    expect(streamer.error?.message).toBe('offline');
    expect(open).toHaveLength(0);
    expect(requested).toHaveLength(5);
    expect(geometries.size).toBe(0);
    expect(visible()).toEqual({ boxes: 1, parts: 0 });
    streamer.retry();
    await look(target, 6);
    await settle();
    expect(streamer.error).toBeNull();
    expect(visible()).toEqual({ boxes: 0, parts: JOINT_PARTS * chunks.length });
    streamer.close();
  });

  it('rejects successful responses from a different plant, chunk or revision', async () => {
    const { look, open, streamer, visible } = setup();
    await look(joint(0, 0), 6);
    await open[0]?.answer((data) => ({ ...data, plantId: 'other' }));
    expect(streamer.error?.message).toContain('different scene chunk');
    await look(joint(1, 0), 6);
    await open[0]?.answer((data) => ({ ...data, chunk: { ...data.chunk, id: 'other' } }));
    expect(streamer.error?.message).toContain('different scene chunk');
    await look(joint(2, 0), 6);
    await open[0]?.answer((data) => ({ ...data, sceneRevision: 2 }));
    expect(streamer.error).toBeInstanceOf(StaleSceneError);
    expect(streamer.loadedChunks).toHaveLength(0);
    expect(visible()).toEqual({ boxes: 3, parts: 0 });
  });

  it('reserves an entire sibling group and counts shared geometry once as views arrive', async () => {
    const { look, target, open, chunks, settle, streamer } = siblings();
    await look(target, 6);
    const count = chunks.length;
    expect(streamer.reserved).toEqual({
      parts: count * JOINT_PARTS,
      chunks: count,
      bytes: count * PENDING,
    });
    expect(streamer.loadedParts).toBe(0);
    await open[2]?.answer();
    const staged = streamer.reserved.bytes - (count - 1) * PENDING;
    expect(streamer.loadedChunks).toHaveLength(0);
    await settle();
    const [first] = streamer.loadedChunks;
    if (!first) throw new Error('No sibling arrived');
    // Each sibling has its own combined buffers and texture. All share their source shapes.
    const shared = staged - first.object.bytes;
    expect(shared).toBeGreaterThan(0);
    expect(streamer.reserved.bytes).toBe(shared + count * first.object.bytes);
    streamer.close();
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
  });

  it('accounts for routing chunks and drops reservations beyond the four active slots', async () => {
    const size = { systems: 1, jointsPerSystem: 25 };
    const { look, open, streamer } = setup({ size });
    const target = joint(0, 12, size);
    await look(target, 1.3);
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 1, bytes: PENDING });
    await open[0]?.answer();
    expect(open).toHaveLength(4);
    expect(streamer.reserved.chunks).toBeGreaterThan(5);
    expect(streamer.reserved.parts).toBe((streamer.reserved.chunks - 1) * JOINT_PARTS);
    await look(target, 400);
    expect(streamer.reserved).toMatchObject({ parts: 0, chunks: 1 });
    expect(streamer.reserved.bytes).toBeGreaterThan(0);
    expect(open).toHaveLength(0);
    streamer.close();
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
  });

  it.each([
    { count: 512, instanceCount: 0 },
    { count: 50, instanceCount: 500 },
  ])(
    'caps the pending set at $count chunks of $instanceCount parts before dispatch',
    async ({ count, instanceCount }) => {
      const { look, station, open, streamer, visible } = setup();
      const manifest = station.manifest();
      const [system] = manifest.rootChunks;
      if (!system) throw new Error('Missing root');
      const roots = Array.from({ length: count + 1 }, (_, index) => ({
        ...system,
        id: systemChunkId(index),
        instanceCount,
      }));
      streamer.open({ ...manifest, rootChunks: roots });
      await look(joint(0, 0), 6);
      expect(open).toHaveLength(0);
      expect(streamer.busy).toBe(false);
      expect(streamer.error?.message).toContain('resource limits');
      expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
      expect(visible()).toEqual({ boxes: SIZE.systems, parts: 0 });

      streamer.open({ ...manifest, rootChunks: roots.slice(0, count) });
      await look(joint(0, 0), 6);
      expect(open).toHaveLength(4);
      expect(streamer.error).toBeNull();
      expect(streamer.reserved).toEqual({
        parts: count * instanceCount,
        chunks: count,
        bytes: PENDING * count,
      });
      streamer.close();
      expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
    },
  );

  it('rejects a response that has more instances than its reservation', async () => {
    const { look, open, streamer, visible } = setup();
    await look(joint(1, 0), 0.6);
    await open[0]?.answer();
    await open[0]?.answer((chunk) => ({
      ...chunk,
      instances: [...chunk.instances, ...chunk.instances],
    }));
    expect(streamer.error?.message).toContain('number of scene parts');
    expect(streamer.reserved).toMatchObject({ parts: 0, chunks: 1 });
    expect(visible().parts).toBe(0);
    streamer.close();
  });

  it('defers distant additive work when the view is full, then refines a selected part', async () => {
    const { look, open, requested, streamer, update, settle, visible } = setup();
    // Two overlapping regions both need additive children. The first is a 25,000-part
    // sibling group. The second can refine to a single fastener without any other group.
    await look(joint(0, 0), 1.3);
    await open[0]?.answer((chunk) => {
      const [large, small] = chunk.children;
      if (!large || !small) throw new Error('Missing joints');
      const siblings = Array.from({ length: 50 }, (_, index) => ({
        ...large,
        id: jointChunkId(0, index + 10),
        instanceCount: 500,
      }));
      return { ...chunk, proxies: [], children: [...siblings, small] };
    });
    expect(streamer.limited).toBe(true);
    expect(streamer.error).toBeNull();
    expect(streamer.reserved.parts).toBe(25_000);
    const pending = [...open];
    const target = joint(0, 1);
    streamer.prioritize(new Box3(target, target));
    update();
    await flush();
    expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
    expect(open.map(({ id }) => id)).toEqual([jointChunkId(0, 1)]);
    await settle();
    expect(streamer.busy).toBe(false);
    expect(streamer.limited).toBe(true);
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    const count = requested.length;
    for (let frame = 0; frame < 20; frame++) {
      streamer.prioritize(new Box3(target, target));
      expect(update()).toBe(false);
    }
    await look(target, 0.3);
    expect(streamer.limited).toBe(false);
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    expect(requested).toHaveLength(count);
    streamer.close();
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
  });

  it('reports oversized render targets at a proxy-only overview and recovers at the limit', async () => {
    let fixed = 0;
    const { look, streamer, update, visible, requested } = setup({ fixedBytes: () => fixed });
    await look(joint(0, 0), 400);
    fixed = MAX_GPU + 1;
    update();
    expect(streamer.error?.message).toContain('resource limits');
    expect(streamer.busy).toBe(false);
    expect(visible()).toEqual({ boxes: SIZE.systems, parts: 0 });
    streamer.retry();
    update();
    expect(streamer.error?.message).toContain('resource limits');
    fixed = MAX_GPU;
    update();
    expect(streamer.error).toBeNull();
    expect(requested).toHaveLength(0);
    streamer.close();
  });

  it('checks fixed costs after evicting the last cached group and reloads on resize', async () => {
    let fixed = 0;
    const { look, streamer, update, settle, visible, requested } = setup({
      fixedBytes: () => fixed,
    });
    const target = joint(1, 0);
    await look(target, 0.6);
    await settle();
    expect(streamer.reserved.chunks).toBe(3);
    fixed = MAX_GPU + 1;
    await look(target, 400);
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
    expect(streamer.error?.message).toContain('resource limits');
    await look(target, 0.6);
    expect(requested).toHaveLength(3);
    fixed = 0;
    update();
    await settle();
    expect(streamer.error).toBeNull();
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    expect(requested).toHaveLength(6);
    streamer.close();
  });

  it('keeps network failures separate when a smaller target frees room', async () => {
    let fixed = 0;
    const { look, open, requested, streamer, update } = setup({ fixedBytes: () => fixed });
    await look(joint(0, 0), 6);
    await open[0]?.fail();
    fixed = MAX_GPU + 1;
    update();
    fixed = 0;
    update();
    expect(streamer.error?.message).toBe('offline');
    expect(requested).toHaveLength(1);
    streamer.close();
  });

  it('protects the centre when pressure leaves room for just one detail request', async () => {
    const size = { systems: 1, jointsPerSystem: 25 };
    const { look, open, streamer, requested } = setup({
      size,
      fixedBytes: () => MAX_GPU - PENDING - 4096,
    });
    await look(joint(0, 12, size), 1.3);
    await open[0]?.answer();
    expect(requested).toEqual([systemChunkId(0), jointChunkId(0, 12)]);
    expect(streamer.reserved.chunks).toBe(2);
    expect(streamer.reserved.bytes).toBeLessThanOrEqual(PENDING + 4096);
    expect(streamer.error?.message).toContain('resource limits');
    streamer.close();
  });

  it('releases pending textures and old geometry under pressure and can retry', async () => {
    let fixed = 0;
    const { look, target, open, streamer, geometries, visible, settle } = siblings(
      false,
      () => fixed,
    );
    await look(target, 6);
    fixed = MAX_GPU;
    await open[2]?.answer();
    expect(streamer.error?.message).toContain('resource limits');
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
    expect(streamer.busy).toBe(false);
    expect(open).toHaveLength(0);
    expect(geometries.size).toBe(0);
    expect(visible()).toEqual({ boxes: 1, parts: 0 });
    fixed = 0;
    streamer.retry();
    await look(target, 6);
    await settle();
    expect(streamer.error).toBeNull();
    expect(visible().parts).toBe(8 * JOINT_PARTS);
    fixed = MAX_GPU;
    await look(target, 400);
    expect(streamer.error).toBeNull();
    expect(geometries.size).toBe(0);
    expect(streamer.reserved).toEqual({ parts: 0, chunks: 0, bytes: 0 });
    streamer.close();
  });

  it('evicts cached detail as soon as the next sibling group is reserved', async () => {
    const { look, settle, open, streamer } = setup({ maxLoadedParts: 40 });
    await look(joint(0, 0), 0.6);
    await settle();
    expect(streamer.loadedParts).toBe(JOINT_PARTS + FASTENERS);
    await look(joint(1, 0), 0.6);
    await open[0]?.answer();
    expect(streamer.loadedParts).toBe(JOINT_PARTS + FASTENERS);
    await open[0]?.answer();
    expect(open[0]?.id).toBe(fastenerChunkId(1, 0));
    expect(streamer.loadedParts).toBe(2 * JOINT_PARTS);
    expect(streamer.reserved.parts).toBe(2 * JOINT_PARTS + FASTENERS);
    streamer.close();
  });

  it('switches back at a smaller size than it switched at', async () => {
    const { look, settle, visible, requested } = setup();
    // A system is about 1 m wide, so it reaches 120 pixels at about 8 m.
    let refineAt = 15;
    while (requested.length === 0) await look(joint(1, 0), (refineAt -= 0.1));
    await settle();
    expect(visible().boxes).toBe(6);
    await look(joint(1, 0), refineAt * 1.15);
    expect(visible().boxes).toBe(6);
    await look(joint(1, 0), refineAt * 1.35);
    expect(visible().boxes).toBe(3);

    // The chunk is still in memory, so coming back needs no request.
    await look(joint(1, 0), 6);
    expect(visible().boxes).toBe(6);
    expect(requested).toHaveLength(1);
  });

  it('removes what was out of view for the longest time, details first', async () => {
    const { look, settle, streamer, geometries, view, requested } = setup({ maxLoadedParts: 80 });
    for (const system of [0, 1, 2]) {
      await look(joint(system, 0), 0.6);
      await settle();
    }
    // Without the fasteners of the first joint, the rest is within the limit.
    expect(streamer.loadedParts).toBe(3 * JOINT_PARTS + 2 * FASTENERS);
    // The other joints are far away, so only their systems are shown as boxes.
    expect(view.partCount).toBe(JOINT_PARTS + FASTENERS);
    // The three kinds of fasteners have a second geometry without small details.
    expect(geometries.size).toBe(5 + 3);

    await look(joint(1, 0), 0.6);
    expect(requested.filter((id) => id === fastenerChunkId(1, 0))).toHaveLength(1);
    await look(joint(0, 0), 0.6);
    await settle();
    expect(requested.filter((id) => id === fastenerChunkId(0, 0))).toHaveLength(2);
    expect(streamer.loadedParts).toBeLessThanOrEqual(80);
  });

  it('drops queued children when a parent leaves the cache near the edge of the view', async () => {
    const { look, open, requested, streamer, geometries, materials } = setup({
      size: { systems: 1, jointsPerSystem: 4 },
      maxLoadedParts: 1,
    });
    await look(new Vector3(0.25, 1, 0.25), 1);
    await open[0]?.answer();
    await open.find(({ id }) => id === jointChunkId(0, 0))?.answer();
    const id = fastenerChunkId(0, 0);
    const child = open.find((request) => request.id === id);
    expect(open).toHaveLength(4);

    // Its parent moves offscreen but this child remains inside the cancellation margin.
    await look(new Vector3(0.57, 1, 0.25), 1);
    expect(child?.signal.aborted).toBe(true);
    expect(requested.filter((chunk) => chunk === id)).toHaveLength(1);
    streamer.close();
    await flush();
    expect(open).toHaveLength(0);
    expect(geometries.size).toBe(0);
    expect(materials.size).toBe(0);
  });

  it('keeps a group that finishes in the margin cached until it enters the view', async () => {
    const { look, open, requested, visible, streamer } = setup({
      size: { systems: 1, jointsPerSystem: 1 },
    });
    const target = new Vector3(0, 1, 0);
    await look(target, 1);
    await look(new Vector3(0.57, 1, 0), 1);
    expect(open.map(({ id }) => id)).toEqual([systemChunkId(0)]);
    await open[0]?.answer();
    expect(streamer.busy).toBe(false);
    expect(streamer.loadedChunks).toHaveLength(1);
    expect(visible()).toEqual({ boxes: 1, parts: 0 });

    await look(target, 1);
    expect(requested).toEqual([systemChunkId(0), jointChunkId(0, 0)]);
    streamer.close();
  });

  it('settles when eviction cancels the last visible request', async () => {
    const { look, open, streamer, visible } = setup({
      size: { systems: 1, jointsPerSystem: 1 },
      maxLoadedParts: 1,
    });
    await look(new Vector3(0, 1, 0), 1);
    await open[0]?.answer();
    await open[0]?.answer();
    expect(open.map(({ id }) => id)).toEqual([fastenerChunkId(0, 0)]);
    expect(streamer.busy).toBe(true);
    await look(new Vector3(0.57, 1, 0), 1);
    expect(open).toHaveLength(0);
    expect(streamer.busy).toBe(false);
    expect(visible()).toEqual({ boxes: 1, parts: 0 });
    streamer.close();
  });

  it('keeps the other parts after a failure and can try again', async () => {
    const { look, open, settle, streamer, visible, requested } = setup();
    await look(joint(1, 0), 0.6);
    await open[0]?.answer();
    await open[0]?.fail();
    expect(streamer.error?.message).toBe('offline');
    expect(streamer.busy).toBe(false);
    expect(visible()).toEqual({ boxes: 6, parts: 0 });

    streamer.retry();
    await look(joint(1, 0), 0.6);
    await settle();
    expect(streamer.error).toBeNull();
    expect(visible().parts).toBe(JOINT_PARTS + FASTENERS);
    expect(requested.filter((id) => id === jointChunkId(1, 0))).toHaveLength(2);
  });

  it('reports a changed scene even after another request failed', async () => {
    const { look, open, streamer } = setup();
    await look(joint(0, 0), 6);
    await open[0]?.fail();
    expect(streamer.error?.message).toBe('offline');
    await look(joint(2, 0), 6);
    await open[0]?.fail(new StaleSceneError());
    expect(streamer.error).toBeInstanceOf(StaleSceneError);
  });

  it('releases everything when it is closed', async () => {
    const { look, settle, streamer, geometries, materials, visible } = setup();
    await look(joint(1, 0), 0.6);
    await settle();
    await look(joint(0, 0), 0.6);
    streamer.close();
    await flush();
    expect(visible()).toEqual({ boxes: 0, parts: 0 });
    expect(geometries.size).toBe(0);
    expect(materials.size).toBe(0);
  });
});
