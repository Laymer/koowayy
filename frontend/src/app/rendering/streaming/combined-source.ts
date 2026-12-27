import type {
  Bounds,
  ChunkDescriptor,
  Plant,
  SceneAssembly,
  SceneChunk,
  SceneInstance,
  SceneManifest,
} from '../../core/contracts/api';
import type { SceneHit } from '../scene/scene-view';
import { CITY_OFFSET, FacilityManifest } from './facility-layout';
import { SceneSource, StaleSceneError } from './scene-source';

function cityPoint({ x, y, z }: Bounds['min']): Bounds['min'] {
  return { x: x + CITY_OFFSET[0], y: y + CITY_OFFSET[1], z: z + CITY_OFFSET[2] };
}

export function cityBounds({ min, max }: Bounds): Bounds {
  return { min: cityPoint(min), max: cityPoint(max) };
}

function union(a: Bounds, b: Bounds): Bounds {
  const corner = (key: 'min' | 'max') => ({
    x: Math[key](a[key].x, b[key].x),
    y: Math[key](a[key].y, b[key].y),
    z: Math[key](a[key].z, b[key].z),
  });
  return { min: corner('min'), max: corner('max') };
}

// ChunkView and ProxyLayer preserve the objects used to identify a pick. Eviction can collect them.
const cityObjects = new WeakSet();

export function isCityHit(hit: SceneHit): boolean {
  return cityObjects.has(hit.kind === 'assembly' ? hit.assembly : hit.part.instance);
}

function move<T extends { bounds: Bounds }>(value: T): T {
  return { ...value, bounds: cityBounds(value.bounds) };
}

function place<T extends SceneAssembly | SceneInstance>(value: T): T {
  // Column-major affine matrices store the translation in elements 12 to 14.
  const worldMatrix = value.worldMatrix.map((n, i) => n + (CITY_OFFSET[i - 12] ?? 0));
  const result = { ...value, worldMatrix };
  cityObjects.add(result);
  return result;
}

function cityAssembly(assembly: SceneAssembly): SceneAssembly {
  return place(move(assembly));
}

function checkManifest(site: SceneManifest, plant: Plant): void {
  if (site.plantId !== plant.id) throw new Error('The server returned a different facility.');
  if (site.sceneRevision < plant.sceneRevision) throw new StaleSceneError();
}

function link(site: SceneManifest, property: string, key: string): unknown {
  const data = site.rootAssemblies.find((a) => a.properties?.[property])?.properties?.[property];
  return (data as Record<string, unknown> | undefined)?.[key];
}

interface Route {
  readonly id: string;
  readonly assemblyId: string;
  readonly city: boolean;
}

/** Keep only routing keys for the current publication, never the chunk payloads. */
class Publication {
  readonly routes = new Map<string, Route>();

  constructor(
    readonly stationRevision: number,
    readonly cityRevision: number,
  ) {}

  descriptors(entries: readonly ChunkDescriptor[], city: boolean): ChunkDescriptor[] {
    return entries.map((entry) => {
      // Chunk IDs are scoped to a plant and revision. Only these local keys reach the streamer.
      const id = city ? `city/${String(this.cityRevision)}/${entry.id}` : entry.id;
      this.routes.set(id, { id: entry.id, assemblyId: entry.assemblyId, city });
      return city ? { ...move(entry), id } : entry;
    });
  }
}

/** One stream and request budget for the two independently published inventories. */
export function combinedSource(
  station: SceneSource,
  city: SceneSource,
  stationPlant: Plant,
  cityPlant: Plant,
): SceneSource {
  let publication: Publication | undefined;
  return {
    // All catalogue model URLs share the same authenticated download endpoint.
    model: (url, signal) => station.model(url, signal),
    async manifest(signal): Promise<FacilityManifest> {
      // Each request belongs to this attempt. A failed half also stops its pending sibling.
      const attempt = new AbortController();
      const request = AbortSignal.any([signal, attempt.signal]);
      const [a, b] = await Promise.all([station.manifest(request), city.manifest(request)]).catch(
        (error: unknown) => {
          attempt.abort();
          throw error;
        },
      );
      signal.throwIfAborted();
      checkManifest(a, stationPlant);
      checkManifest(b, cityPlant);
      if (
        link(a, 'energyFlow', 'cityId') !== b.plantId ||
        link(b, 'cityGrid', 'plantId') !== a.plantId
      )
        throw new Error('The station and city do not share a grid.');

      const bounds = cityBounds(b.bounds);
      const camera = {
        ...b.camera,
        position: cityPoint(b.camera.position),
        target: cityPoint(b.camera.target),
      };
      publication = new Publication(a.sceneRevision, b.sceneRevision);
      return {
        ...a,
        sites: { station: { camera: a.camera, bounds: a.bounds }, city: { camera, bounds } },
        bounds: union(a.bounds, bounds),
        rootAssemblies: [...a.rootAssemblies, ...b.rootAssemblies.map(cityAssembly)],
        proxies: [...a.proxies, ...b.proxies.map(move)],
        rootChunks: [
          ...publication.descriptors(a.rootChunks, false),
          ...publication.descriptors(b.rootChunks, true),
        ],
        materials: [...new Map([...a.materials, ...b.materials].map((m) => [m.id, m])).values()],
      };
    },
    async chunk(id, revision, signal): Promise<SceneChunk> {
      const current = publication;
      if (current?.stationRevision !== revision) throw new StaleSceneError();
      const route = current.routes.get(id);
      if (!route) throw new Error('Unknown facility scene chunk.');
      const source = route.city ? city : station;
      const plant = route.city ? cityPlant : stationPlant;
      const expected = route.city ? current.cityRevision : current.stationRevision;
      const data = await source.chunk(route.id, expected, signal);
      signal.throwIfAborted();
      if (current !== publication || data.sceneRevision !== expected) throw new StaleSceneError();
      if (
        data.plantId !== plant.id ||
        data.chunk.id !== route.id ||
        data.chunk.assemblyId !== route.assemblyId
      )
        throw new Error('The server returned a different scene chunk.');

      const children = current.descriptors(data.children, route.city);
      if (!route.city) return data;
      return {
        ...data,
        plantId: stationPlant.id,
        sceneRevision: revision,
        chunk: { ...move(data.chunk), id },
        children,
        proxies: data.proxies.map(move),
        assemblies: data.assemblies.map(cityAssembly),
        instances: data.instances.map(place),
      };
    },
  };
}
