import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from './app.config';
import { AuthSession } from './core/auth/auth-session';
import { Plant, SceneChunk } from './core/contracts/api';
import { FacilityViewers } from './features/explorer/facility-viewers';
import type { Size } from './rendering/engine/viewer-engine';
import { ScenePart } from './rendering/scene/instance-batch';
import { SceneListener, SceneViewer } from './rendering/scene-viewer';
import { combinedSource } from './rendering/streaming/combined-source';
import { jointChunk, jointManifest } from './rendering/testing/joint-scene';
import { FacilityPair } from './shared/facilities';

function site(id: string, code: string, name: string): Plant {
  return {
    id,
    code,
    name,
    description: '',
    partCount: 35,
    assemblyCount: 1,
    sceneRevision: 1,
    bounds: jointManifest(id).bounds,
  };
}

const matra = site('matra', 'MNP-001', 'Mátra');
const harbor = site('harbor', 'HBC-001', 'Harbor City');
const heating = site('heating', 'KDH-001', 'Kőris');
const demo = [harbor, heating, matra];
const cityBounds = {
  min: { x: 1650.89, y: 0.955, z: -199.11 },
  max: { x: 1651.11, y: 1.035, z: -198.89 },
};

function first<T>(rows: readonly T[]): T {
  const [value] = rows;
  if (!value) throw new Error('Empty fixture');
  return value;
}

function root(plant: Plant) {
  return {
    ...first(jointManifest(plant.id).rootAssemblies),
    plantId: plant.id,
    id: plant.id + '-root',
    code: plant.code,
    name: plant.name + ' assembly',
    parentAssemblyId: null,
  };
}

function partOf(chunk: SceneChunk): ScenePart {
  const instance = first(chunk.instances);
  const definition = chunk.definitions[instance.definitionId];
  if (!definition) throw new Error('Missing fixture definition');
  return { instance, definition, assembly: first(chunk.assemblies) };
}

/** Exercise actual hit ownership, including the weak identity of a streamed city instance. */
async function cityPicks() {
  const source = (plant: Plant) => {
    const properties =
      plant === matra ? { energyFlow: { cityId: harbor.id } } : { cityGrid: { plantId: matra.id } };
    const assembly = { ...root(plant), properties };
    const chunk = jointChunk(plant.id);
    chunk.chunk = { ...chunk.chunk, assemblyId: assembly.id };
    chunk.assemblies = [assembly];
    chunk.instances = [
      { ...first(chunk.instances), id: plant.id + '-part', parentAssemblyId: assembly.id },
    ];
    return {
      manifest: () =>
        Promise.resolve({
          ...jointManifest(plant.id),
          rootAssemblies: [assembly],
          rootChunks: [chunk.chunk],
        }),
      chunk: () => Promise.resolve(chunk),
      model: () => Promise.reject(new Error('Unexpected model request')),
    };
  };
  const shared = combinedSource(source(matra), source(harbor), matra, harbor);
  const { signal } = new AbortController();
  const scene = await shared.manifest(signal);
  const city = await shared.chunk(first(scene.rootChunks.slice(1)).id, scene.sceneRevision, signal);
  return { assembly: first(city.assemblies), part: partOf(city) };
}

/** Use the real route, HTTP, cache and energy components. Stub only the WebGL device. */
class View {
  readonly canPause = true;
  readonly sceneRevision = 1;
  readonly attach = vi.fn();
  readonly destroy = vi.fn();
  readonly detach = vi.fn();
  readonly load = vi.fn();
  readonly showSite = vi.fn();
  readonly select = vi.fn();
  readonly preview = vi.fn();
  readonly focusSelection = vi.fn(() => true);
  readonly findPart = vi.fn<SceneViewer['findPart']>(() => null);
  readonly partsOf = vi.fn<SceneViewer['partsOf']>(() => []);
  readonly setEnergyFlow = vi.fn();
  readonly setNetworkFlow = vi.fn();
  readonly energyFlow;

  constructor(
    readonly id: string,
    public listener: SceneListener,
    readonly pair?: FacilityPair,
  ) {
    this.energyFlow = pair
      ? { unitCount: 10, netPowerPerUnitGw: 2, cityId: pair.city.id, feeders: [] }
      : null;
  }

  listen(listener: SceneListener) {
    this.listener = listener;
  }

  ready() {
    this.listener.onStatus({
      phase: 'ready',
      totalParts: this.pair ? 70 : 35,
      loadedParts: 3,
      failedParts: 0,
    });
    TestBed.tick();
  }
}

@Injectable()
class Views extends FacilityViewers {
  readonly created: View[] = [];
  useBrowserRenderer = false;

  protected override create(
    id: string,
    listener: SceneListener,
    size: Size,
    pair?: FacilityPair,
  ): SceneViewer {
    if (this.useBrowserRenderer) return super.create(id, listener, size, pair);
    const view = new View(id, listener, pair);
    this.created.push(view);
    return view as unknown as SceneViewer;
  }
}

describe('one facility across both network routes', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let router: Router;
  let views: View[];

  beforeEach(async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        Views,
        { provide: FacilityViewers, useExisting: Views },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    views = TestBed.inject(Views).created;
    const signedIn = TestBed.inject(AuthSession).restore();
    http.expectOne('/api/v1/auth/me').flush({ id: 'a', username: 'reader', roles: ['VIEWER'] });
    await signedIn;
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    http.verify({ ignoreCancelled: true });
  });

  const request = (path: string) => http.expectOne('/api/v1/plants' + path);
  const element = (selector: string) => {
    const target = harness.routeNativeElement?.querySelector<HTMLElement>(selector);
    if (!target) throw new Error('No matching element ' + selector);
    return target;
  };
  // Flush pending HTTP completions, router events and the promises used by the assembly directory.
  const settle = async () => {
    TestBed.tick();
    for (let turn = 0; turn < 2; turn++) {
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    }
  };
  const click = async (label: string) => {
    const button = Array.from(element('kw-explorer-page').querySelectorAll('button')).find(
      (el) => el.textContent.trim() === label,
    );
    if (!button) throw new Error('Missing button ' + label);
    button.click();
    await settle();
  };
  const start = async (plant: Plant, query = '') => {
    await harness.navigateByUrl('/plants/' + plant.id + query);
    http.expectOne('/api/v1/catalogue/categories').flush([]);
    request('/' + plant.id + '/assemblies').flush([root(plant)]);
    request('/' + plant.id).flush(plant);
  };
  const open = async (plant: Plant, query = '', plants = demo) => {
    await start(plant, query);
    request('').flush(plants);
    await settle();
    return first(views);
  };

  it('keeps the settled part count legible alongside the zoom hint only while detail is limited', async () => {
    const view = await open(matra);
    view.listener.onStatus({
      phase: 'ready',
      totalParts: 70,
      loadedParts: 3,
      failedParts: 0,
      limited: true,
    });
    TestBed.tick();
    const status = element('kw-scene-viewport .status');
    expect(status.firstElementChild?.textContent).toBe('3 of 70 parts shown');
    expect(status.textContent).toContain('Zoom in for more detail.');
    view.ready();
    expect(status.textContent).toBe('3 of 70 parts shown');
  });

  it('queues an explicit station request while a direct city link is still loading', async () => {
    const view = await open(harbor);
    expect(view.pair).toEqual({ plant: matra, city: harbor });
    expect(view.showSite).not.toHaveBeenCalled();
    await click('Mátra');
    expect(router.url).toBe('/plants/matra');
    request('/matra/assemblies').flush([root(matra)]);
    expect(view.showSite).not.toHaveBeenCalled();
    view.ready();
    expect(view.showSite.mock.calls).toEqual([['plant']]);
    expect(views).toHaveLength(1);
  });

  it('never focuses a resident city part under a station URL, including after a 404', async () => {
    const { part } = await cityPicks();
    expect(part.assembly).toMatchObject({ bounds: cityBounds });
    const view = await open(matra, '?part=harbor-part');
    view.findPart.mockReturnValue(part);
    view.ready();
    expect(view.select).toHaveBeenLastCalledWith(null);
    expect(view.focusSelection).not.toHaveBeenCalled();
    const location = request('/matra/parts/harbor-part/location');
    request('/matra/parts/harbor-part').flush(null, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(location.cancelled).toBe(true);
    expect(element('.inspector [role=alert]').textContent).toContain('not in the facility');
    expect(router.url).toBe('/plants/matra?part=harbor-part');
    expect(view.select).toHaveBeenLastCalledWith(null);
    expect(view.focusSelection).not.toHaveBeenCalled();
  });

  it('switches trees and cameras in one viewer, then releases the pair at an unrelated site', async () => {
    const view = await open(matra);
    view.ready();
    expect(view.showSite).not.toHaveBeenCalled();
    expect(element('h1').textContent).toBe('Mátra & Harbor City');
    const active = () => element('kw-site-selector [aria-pressed=true]').textContent.trim();
    expect(active()).toBe('Mátra');
    const meters = element('kw-energy-network');
    const cityPower = element('[aria-label="Harbor City supply"]');
    cityPower.click();
    await click('Grid');
    expect(view.showSite).toHaveBeenLastCalledWith('grid');
    expect(router.url).toBe('/plants/matra');
    await click('City');
    request('/harbor/assemblies').flush([root(harbor)]);
    await settle();
    expect(active()).toBe('Harbor City');
    expect(view.showSite).toHaveBeenLastCalledWith('city');
    expect(element('[role=treeitem]').textContent).toContain('Harbor City assembly');
    const district = element('[role=treeitem]');
    district.dispatchEvent(new Event('pointerenter'));
    TestBed.tick();
    expect(view.preview).toHaveBeenLastCalledWith(cityBounds);
    district.click();
    await settle();
    expect(router.url).toBe('/plants/harbor?assembly=harbor-root');
    expect(view.select).toHaveBeenLastCalledWith({
      kind: 'assembly',
      id: 'harbor-root',
      bounds: cityBounds,
    });
    expect(view.focusSelection).toHaveBeenCalledOnce();
    expect(element('kw-assembly-inspector h2').textContent).toBe(harbor.code);
    await click('Harbor City');
    expect(router.url).toBe('/plants/harbor');
    expect(view.select).toHaveBeenLastCalledWith(null);
    await click('Plant');
    expect(active()).toBe('Mátra');
    expect(element('kw-energy-network')).toBe(meters);
    expect(cityPower.getAttribute('aria-checked')).toBe('false');
    expect(view.preview).toHaveBeenLastCalledWith(null);
    expect(view.showSite.mock.calls).toEqual([['grid'], ['city'], ['city'], ['plant']]);
    expect(view.attach).toHaveBeenCalledOnce();
    expect(views).toHaveLength(1);
    expect(view.destroy).not.toHaveBeenCalled();

    await harness.navigateByUrl('/plants/heating');
    expect(view.destroy).toHaveBeenCalledOnce();
    expect(view.detach).not.toHaveBeenCalled();
    request('/heating/assemblies').flush([root(heating)]);
    request('/heating').flush(heating);
    await settle();
    expect(views.map(({ id }) => id)).toEqual(['matra', 'heating']);
    expect(element('h1').textContent).toBe('Kőris');
    expect(meters.isConnected).toBe(false);

    await harness.navigateByUrl('/plants/harbor');
    request('/harbor').flush(harbor);
    request('').flush(demo);
    await settle();
    const fresh = first(views.slice(2));
    expect(fresh).not.toBe(view);
    fresh.ready();
    expect(fresh.showSite.mock.calls).toEqual([['city']]);
    expect(element('[aria-label="Harbor City supply"]').getAttribute('aria-checked')).toBe('true');
  });

  it('pins picked objects on their owning routes and leaves the camera where the user clicked', async () => {
    const { part, assembly } = await cityPicks();
    const view = await open(matra);
    view.findPart.mockImplementation((id) => (id === part.instance.id ? part : null));
    view.ready();
    view.listener.onPin({ kind: 'part', id: part.instance.id, part });
    await settle();
    expect(router.url).toBe('/plants/harbor?part=harbor-part');
    expect(element('kw-part-inspector h2').textContent).toBe(part.instance.instanceCode);
    request('/harbor/assemblies').flush([root(harbor)]);
    request('/harbor/parts/harbor-part/location').flush({
      assemblyPath: [root(harbor)],
      bounds: harbor.bounds,
    });
    request('/harbor/parts/harbor-part').flush({ ...part.instance, definition: part.definition });
    await settle();
    expect(element('[aria-label="Selected assembly"]').textContent).toContain(
      'Harbor City assembly',
    );
    expect(view.select).toHaveBeenLastCalledWith({
      kind: 'part',
      id: part.instance.id,
      bounds: cityBounds,
    });

    const unit = root(matra);
    view.listener.onPin({ kind: 'assembly', id: unit.id, assembly: unit });
    await settle();
    expect(router.url).toBe('/plants/matra?assembly=matra-root');
    expect(view.select).toHaveBeenLastCalledWith({
      kind: 'assembly',
      id: unit.id,
      bounds: matra.bounds,
    });
    view.partsOf.mockReturnValue([part]);
    view.listener.onPin({ kind: 'assembly', id: assembly.id, assembly });
    await settle();
    expect(router.url).toBe('/plants/harbor?assembly=harbor-root');
    expect(view.showSite).not.toHaveBeenCalled();
    expect(view.focusSelection).not.toHaveBeenCalled();
    element('kw-assembly-inspector button').click();
    await settle();
    expect(router.url).toBe('/plants/harbor?part=harbor-part');
    expect(view.focusSelection).toHaveBeenCalledOnce();
    const pending = request('/harbor/parts/harbor-part');
    view.listener.onPin(null);
    await settle();
    expect(router.url).toBe('/plants/harbor');
    expect(pending.cancelled).toBe(true);
    expect(view.select).toHaveBeenLastCalledWith(null);
  });

  it('resolves a cold city part link in world metres after a transient inspector error', async () => {
    const view = await open(harbor, '?part=remote');
    view.ready();
    expect(view.showSite).not.toHaveBeenCalled();
    expect(view.focusSelection).not.toHaveBeenCalled();
    request('/harbor/parts/remote').flush(null, { status: 503, statusText: 'Unavailable' });
    expect(request('/harbor/parts/remote/location').cancelled).toBe(true);
    await settle();
    expect(element('.inspector [role=alert]').textContent).toContain('cannot be reached');
    await click('Try again');
    const remote = partOf(jointChunk(harbor.id));
    request('/harbor/parts/remote/location').flush({
      assemblyPath: [root(harbor)],
      bounds: harbor.bounds,
    });
    request('/harbor/parts/remote').flush({
      ...remote.instance,
      id: 'remote',
      instanceCode: 'INTAKE-T4',
      definition: remote.definition,
    });
    await settle();
    expect(element('kw-part-inspector h2').textContent).toBe('INTAKE-T4');
    expect(view.select).toHaveBeenLastCalledWith({
      kind: 'part',
      id: 'remote',
      bounds: cityBounds,
    });
    expect(view.focusSelection).toHaveBeenCalledOnce();
    expect(view.showSite).not.toHaveBeenCalled();
  });

  it('ignores a superseded assembly lookup and clears a missing assembly in place', async () => {
    const view = await open(harbor, '?assembly=west');
    view.ready();
    const late = request('/harbor/assemblies/west');
    await harness.navigateByUrl('/plants/harbor?assembly=east');
    request('/harbor/assemblies/east').flush({ ...root(harbor), id: 'east', code: 'EAST' });
    await settle();
    late.flush({ ...root(harbor), id: 'west', code: 'WEST' });
    await settle();
    expect(element('kw-assembly-inspector h2').textContent).toBe('EAST');
    expect(view.focusSelection).toHaveBeenCalledOnce();
    expect(view.showSite).not.toHaveBeenCalled();
    await harness.navigateByUrl('/plants/harbor?assembly=missing');
    request('/harbor/assemblies/missing').flush(null, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(router.url).toBe('/plants/harbor');
    expect(view.select).toHaveBeenLastCalledWith(null);
  });

  it('retries failed site discovery before creating a viewer and frames the city only once', async () => {
    await start(harbor);
    request('').flush(null, { status: 503, statusText: 'Unavailable' });
    await settle();
    expect(views).toHaveLength(0);
    expect(element('[role=alert]').textContent).toContain('cannot be reached');
    await click('Try again');
    request('/harbor').flush(harbor);
    request('').flush(demo);
    await settle();
    const view = first(views);
    expect(view.showSite).not.toHaveBeenCalled();
    view.ready();
    view.ready();
    expect(view.showSite.mock.calls).toEqual([['city']]);
  });

  it.each([
    { title: 'standalone station', plants: [matra] },
    { title: 'different station ID', plants: [harbor, { ...matra, id: 'other' }] },
  ])('does not pair a $title with an unverified city', async ({ plants }) => {
    const view = await open(matra, '?part=local', plants);
    const part = partOf(jointChunk(matra.id));
    view.findPart.mockReturnValue(part);
    view.ready();
    expect(view.pair).toBeUndefined();
    expect(element('h1').textContent).toBe('Mátra');
    expect(element('.tree').querySelector('kw-site-selector')).toBeNull();
    expect(element('kw-part-inspector h2').textContent).toBe(part.instance.instanceCode);
    request('/matra/parts/local/location').flush({ assemblyPath: [], bounds: matra.bounds });
    request('/matra/parts/local').flush({
      ...part.instance,
      id: 'local',
      definition: part.definition,
    });
    await settle();
    expect(view.select).toHaveBeenLastCalledWith({
      kind: 'part',
      id: 'local',
      bounds: matra.bounds,
    });
  });

  it.each([
    { title: 'network', plants: demo },
    { title: 'standalone station', plants: [matra] },
  ])(
    'keeps the $title tree and inspector usable when the browser lacks WebGL',
    async ({ plants }) => {
      TestBed.inject(Views).useBrowserRenderer = true;
      vi.stubGlobal('ResizeObserver', vi.fn());
      const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      await start(matra);
      request('').flush(plants);
      await settle();
      expect(context).toHaveBeenCalledWith('webgl2', expect.objectContaining({ antialias: true }));
      expect(element('.workspace').textContent).toContain('3D view is not available');
      expect(element('.workspace').querySelector('canvas')).toBeNull();
      if (plants === demo) {
        await click('Harbor City');
        request('/harbor/assemblies').flush([root(harbor)]);
        await settle();
      }
      const selected = plants === demo ? harbor : matra;
      element('[role=treeitem]').click();
      await settle();
      expect(router.url).toBe('/plants/' + selected.id + '?assembly=' + selected.id + '-root');
      expect(element('kw-assembly-inspector h2').textContent).toBe(selected.code);
    },
  );
});
