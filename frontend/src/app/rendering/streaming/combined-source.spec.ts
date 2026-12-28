import { Group } from 'three';
import type { Plant, SceneAssembly, SceneManifest } from '../../core/contracts/api';
import { GeometryCache } from '../geometry/geometry-cache';
import { ProceduralGeometryProvider } from '../geometry/generators';
import { MaterialRegistry } from '../materials/material-registry';
import { ChunkView } from '../scene/chunk-view';
import { SceneView } from '../scene/scene-view';
import { jointChunk, jointManifest } from '../testing/joint-scene';
import {
  fastenerChunkId,
  jointChunkId,
  StationScene,
  systemChunkId,
} from '../testing/station-scene';
import { cityBounds, combinedSource, isCityHit } from './combined-source';
import type { FacilityManifest } from './facility-layout';
import { SceneSource, StaleSceneError } from './scene-source';

function first<T>(rows: readonly T[]): T {
  const [item] = rows;
  if (!item) throw new Error('Empty fixture');
  return item;
}

function plant({ plantId, sceneRevision, bounds }: SceneManifest): Plant {
  return {
    id: plantId,
    code: plantId,
    name: plantId,
    description: '',
    assemblyCount: 1,
    partCount: 35,
    sceneRevision,
    bounds,
  };
}

function setup() {
  const controller = new AbortController();
  const { signal } = controller;
  const station = jointManifest('station', 3);
  const joint = jointChunk('station', 3);
  // Exercise an identical chunk ID in both inventories and independent publication numbers.
  joint.chunk = { ...joint.chunk, id: systemChunkId(0) };
  station.rootChunks = [joint.chunk];
  station.rootAssemblies = station.rootAssemblies.map((a) => ({
    ...a,
    properties: { energyFlow: { cityId: 'city' } },
  }));
  const detail = new StationScene('city', { systems: 1, jointsPerSystem: 1 }, 7);
  const city = detail.manifest();
  first(city.rootAssemblies).properties = {
    cityGrid: { plantId: 'station', paths: [[[-830, 8, 105]]], windows: [[20, 42, 30]] },
  };
  const main = {
    manifest: vi.fn<SceneSource['manifest']>().mockResolvedValue(station),
    chunk: vi.fn<SceneSource['chunk']>().mockResolvedValue(joint),
    model: vi.fn<SceneSource['model']>().mockResolvedValue(new ArrayBuffer(16)),
  };
  const harbor = {
    manifest: vi.fn<SceneSource['manifest']>().mockResolvedValue(city),
    chunk: vi.fn<SceneSource['chunk']>((id) => {
      const chunk = detail.chunk(id);
      if (!chunk) throw new Error('No such city chunk');
      return Promise.resolve(chunk);
    }),
    model: vi.fn<SceneSource['model']>(),
  };
  const source = combinedSource(main, harbor, plant(station), plant(city));
  const open = (): Promise<FacilityManifest> => source.manifest(signal);
  const read = (id: string) => source.chunk(id, 3, signal);
  return { source, station, city, main, harbor, detail, open, read, controller, signal, joint };
}

function fromCity(assembly: SceneAssembly) {
  return isCityHit({ kind: 'assembly', id: assembly.id, assembly });
}

describe('one scene for Mátra and Harbor City', () => {
  it('places both cameras, proxies and assemblies in metres and leaves feeder data local', async () => {
    const { source, main, harbor, station, city, open, signal } = setup();
    const before = structuredClone([station, city]);
    const combined = await open();
    const request = first(main.manifest.mock.calls)[0];
    expect(request.aborted).toBe(false);
    expect(harbor.manifest).toHaveBeenCalledWith(request);
    expect(main.chunk).not.toHaveBeenCalled();
    expect(harbor.chunk).not.toHaveBeenCalled();
    expect(combined.plantId).toBe('station');
    expect(combined.sceneRevision).toBe(3);
    expect(combined.camera).toEqual(station.camera);
    expect(combined.materials).toEqual(station.materials);
    const translated = {
      min: { x: 1648.89, y: 0.955, z: -196.11 },
      max: { x: 1649.11, y: 1.035, z: -195.89 },
    };
    expect(cityBounds(city.bounds)).toEqual(translated);
    expect(combined.bounds).toEqual({
      min: { ...station.bounds.min, z: -196.11 },
      max: { ...station.bounds.max, x: 1649.11 },
    });
    expect(combined.sites?.station).toEqual({ camera: station.camera, bounds: station.bounds });
    expect(combined.sites?.city).toEqual({
      bounds: translated,
      camera: {
        position: { x: 1649, y: 20.055, z: -175.945 },
        target: { x: 1649, y: 1, z: -196 },
        verticalFovDegrees: 45,
      },
    });
    expect(combined.proxies[0]).toEqual(station.proxies[0]);
    expect(combined.proxies[1]?.bounds).toEqual(translated);
    expect(combined.rootChunks[1]?.bounds).toEqual(translated);
    expect(fromCity(first(combined.rootAssemblies))).toBe(false);
    const intake = first(combined.rootAssemblies.slice(1));
    expect(fromCity(intake)).toBe(true);
    expect(intake.bounds).toEqual(translated);
    expect(intake.worldMatrix.slice(12)).toEqual([1651, 1, -199, 1]);
    expect(intake.properties).toEqual(first(city.rootAssemblies).properties);
    expect([station, city]).toEqual(before);
    expect(await source.model('/models/impeller', signal)).toHaveProperty('byteLength', 16);
    expect(main.model).toHaveBeenCalledWith('/models/impeller', signal);
  });

  it('routes equal keys and all descendants with the owning revision and keeps picks attributable', async () => {
    const { read, open, main, harbor, signal, detail, joint } = setup();
    const { rootChunks } = await open();
    const stationId = first(rootChunks).id;
    const cityId = first(rootChunks.slice(1)).id;
    expect(cityId).not.toBe(stationId);
    const local = await read(stationId);
    expect(local).toEqual(joint);
    expect(main.chunk).toHaveBeenCalledWith(systemChunkId(0), 3, signal);
    const root = await read(cityId);
    expect(root.chunk).toEqual(rootChunks[1]);
    expect(root.plantId).toBe('station');
    expect(root.sceneRevision).toBe(3);
    expect(root.assemblies.every(fromCity)).toBe(true);
    expect(first(root.proxies).bounds).toEqual(first(root.children).bounds);
    expect(first(root.proxies).bounds.min.x).toBe(1648.89);
    const before = detail.chunk(jointChunkId(0, 0));
    if (!before) throw new Error('Missing fixture');
    const original = structuredClone(before);
    harbor.chunk.mockResolvedValueOnce(before);
    const parts = await read(first(root.children).id);
    expect(parts.chunk).toEqual(first(root.children));
    expect(parts.definitions).toEqual(before.definitions);
    expect(first(parts.instances).worldMatrix.slice(12)).toEqual([1649, 1, -196, 1]);
    expect(parts.instances[1]?.worldMatrix.slice(0, 12)).toEqual(
      before.instances[1]?.worldMatrix.slice(0, 12),
    );
    expect(before).toEqual(original);
    const fasteners = await read(first(parts.children).id);
    expect(fasteners.chunk).toEqual(first(parts.children));
    expect(harbor.chunk.mock.calls).toEqual([
      [systemChunkId(0), 7, signal],
      [jointChunkId(0, 0), 7, signal],
      [fastenerChunkId(0, 0), 7, signal],
    ]);
    const resources = {
      geometries: new GeometryCache([new ProceduralGeometryProvider()]),
      materials: new MaterialRegistry(),
    };
    const view = new SceneView(new Group(), { hover: '#fff', selection: '#fff' });
    for (const data of [local, parts]) {
      const loaded = await ChunkView.create(data, resources);
      view.addChunks([loaded]);
      const hit = view.findPart(first(data.instances).id);
      if (!hit) throw new Error('Part not loaded');
      expect(isCityHit(hit)).toBe(data === parts);
      view.removeChunks([loaded]);
      loaded.dispose();
    }
    view.dispose();
    expect(resources.geometries.size).toBe(0);
    expect(resources.materials.size).toBe(0);
  });

  it.each(['station', 'city'] as const)(
    'checks the %s manifest against the protected read',
    async (site) => {
      const demo = setup();
      const manifest = demo[site];
      manifest.sceneRevision--;
      await expect(demo.open()).rejects.toBeInstanceOf(StaleSceneError);
      manifest.sceneRevision += 2;
      const updated = await demo.open();
      expect(updated.sceneRevision).toBe(demo.station.sceneRevision);
      manifest.plantId = 'unexpected';
      await expect(demo.open()).rejects.toThrow('different facility');
    },
  );

  it('requires reciprocal metadata before joining the two inventories', async () => {
    const { open, station, city } = setup();
    const intake = first(city.rootAssemblies);
    const grid = intake.properties;
    intake.properties = { cityGrid: { plantId: 'wrong' } };
    await expect(open()).rejects.toThrow('share a grid');
    intake.properties = grid;
    delete first(station.rootAssemblies).properties;
    await expect(open()).rejects.toThrow('share a grid');
  });

  it('rejects unknown, stale and mismatched responses before rewriting city identity', async () => {
    const { source, harbor, open, read, signal, detail } = setup();
    await expect(read('unknown')).rejects.toBeInstanceOf(StaleSceneError);
    const id = first((await open()).rootChunks.slice(1)).id;
    await expect(read('unknown')).rejects.toThrow('Unknown');
    await expect(source.chunk(id, 1, signal)).rejects.toBeInstanceOf(StaleSceneError);
    expect(harbor.chunk).not.toHaveBeenCalled();
    const result = detail.chunk(systemChunkId(0));
    if (!result) throw new Error('Missing fixture');
    harbor.chunk.mockResolvedValueOnce({ ...result, sceneRevision: 3 });
    await expect(read(id)).rejects.toBeInstanceOf(StaleSceneError);
    for (const incorrect of [
      { ...result, plantId: 'station' },
      { ...result, chunk: { ...result.chunk, id } },
      { ...result, chunk: { ...result.chunk, assemblyId: 'wrong' } },
    ]) {
      harbor.chunk.mockResolvedValueOnce(incorrect);
      await expect(read(id)).rejects.toThrow('different scene chunk');
    }
  });

  it('drops a late reply when only the city publishes a new revision', async () => {
    const { open, read, harbor, city, detail, signal } = setup();
    const id = first((await open()).rootChunks.slice(1)).id;
    const previous = detail.chunk(systemChunkId(0));
    if (!previous) throw new Error('Missing fixture');
    let finish!: () => void;
    harbor.chunk.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => {
          resolve(previous);
        };
      }),
    );
    const old = read(id);
    city.sceneRevision++;
    const next = first((await open()).rootChunks.slice(1)).id;
    finish();
    await expect(old).rejects.toBeInstanceOf(StaleSceneError);
    await expect(read(id)).rejects.toThrow('Unknown');
    harbor.chunk.mockResolvedValueOnce({ ...previous, sceneRevision: 8 });
    await read(next);
    expect(harbor.chunk).toHaveBeenLastCalledWith(systemChunkId(0), 8, signal);
  });

  it('stops the other manifest request on error and permits a fresh attempt', async () => {
    const { open, main, harbor, signal } = setup();
    main.manifest.mockRejectedValueOnce(new Error('offline'));
    harbor.manifest.mockImplementationOnce(
      (request) =>
        new Promise((_, reject) => {
          request.addEventListener('abort', () => {
            reject(new Error('cancelled'));
          });
        }),
    );
    await expect(open()).rejects.toThrow('offline');
    expect(first(harbor.manifest.mock.calls)[0].aborted).toBe(true);
    expect(signal.aborted).toBe(false);
    await expect(open()).resolves.toHaveProperty('sites');
  });

  it('honours cancellation even if a transport resolves an abandoned request', async () => {
    const { open, read, controller } = setup();
    const id = first((await open()).rootChunks.slice(1)).id;
    const pending = read(id);
    const reload = open();
    controller.abort();
    await expect(pending).rejects.toHaveProperty('name', 'AbortError');
    await expect(reload).rejects.toHaveProperty('name', 'AbortError');
  });
});
