import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap, tap, throwError } from 'rxjs';
import { WebglSupport } from '../../core/configuration/webgl-support';
import { Assembly, Bounds, Plant } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { ApiError } from '../../core/http/api-error';
import { cityBounds, isCityHit } from '../../rendering/streaming/combined-source';
import { COMBINED_NAME, FacilitySite, facilityPair, isNetworkSite } from '../../shared/facilities';
import { SiteSelector } from './site-selector';
import { ScenePart } from '../../rendering/scene/instance-batch';
import { SceneHit } from '../../rendering/scene/scene-view';
import { SceneStatus, Selection } from '../../rendering/scene-viewer';
import { RequestError } from '../../shared/request-error/request-error';
import { AssemblyDirectory } from './assembly-directory';
import { AssemblyInspector } from './assembly-inspector';
import { AssemblyTree } from './assembly-tree';
import { PartInspector } from './part-inspector';
import { FacilityViewers } from './facility-viewers';
import { SceneViewport } from './scene-viewport';

/** Explores one facility in 3D. The selected object is in the address, so links to it work. */
@Component({
  selector: 'kw-explorer-page',
  imports: [
    AssemblyInspector,
    AssemblyTree,
    PartInspector,
    RequestError,
    RouterLink,
    SceneViewport,
    SiteSelector,
  ],
  providers: [AssemblyDirectory],
  templateUrl: './explorer-page.html',
  styleUrl: './explorer-page.css',
})
export class ExplorerPage {
  /** Route parameter. */
  readonly plantId = input.required<string>();
  /** Query parameters with the selected object. A part takes precedence. */
  readonly part = input<string>();
  readonly assembly = input<string>();

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly directory = inject(AssemblyDirectory);
  private readonly viewers = inject(FacilityViewers);
  private readonly viewport = viewChild(SceneViewport);

  protected readonly webgl = inject(WebglSupport).available;
  protected readonly treeOpen = signal(!window.matchMedia('(width < 48rem)').matches);
  protected readonly inspectorOpen = linkedSignal({
    source: this.plantId,
    computation: () => true,
  });
  protected readonly previewed = linkedSignal({
    source: this.plantId,
    computation: (): Assembly | null => null,
  });
  private pendingSite?: FacilitySite;
  private readonly sceneStatus = signal<SceneStatus | null>(null);

  // Switching the addressed inventory inside a facility keeps its viewer, clock and requests.
  private readonly linkedIds = signal<readonly string[]>([]);
  protected readonly facility = rxResource({
    params: () => {
      const id = this.plantId().toLowerCase();
      const [entry, other] = this.linkedIds();
      return id === other ? entry : id;
    },
    stream: ({ params: id }) =>
      this.viewers.plant(id).pipe(
        switchMap((plant) => this.discover(plant)),
        tap(({ city, plant }) => {
          this.linkedIds.set(city ? [id, city.id === id ? plant.id : city.id] : []);
        }),
      ),
  });
  protected readonly display = computed(() =>
    this.facility.hasValue() ? this.facility.value() : undefined,
  );
  protected readonly title = computed(() => {
    const display = this.display();
    return display?.city ? COMBINED_NAME : display?.plant.name;
  });
  protected readonly site = computed((): FacilitySite =>
    this.display()?.city?.id === this.plantId().toLowerCase() ? 'city' : 'plant',
  );

  private discover(plant: Plant) {
    const single: { plant: Plant; city?: Plant } = { plant };
    if (!isNetworkSite(plant)) return of(single);
    return this.api.get('/plants').pipe(
      map((plants) => {
        const pair = facilityPair(plants);
        if (!pair || (pair.plant.id !== plant.id && pair.city.id !== plant.id)) return single;
        return pair;
      }),
    );
  }

  /** API bounds are local to the inventory. Only the renderer uses the combined coordinates. */
  private worldBounds(bounds?: Bounds): Bounds | null {
    if (!bounds) return null;
    return this.site() === 'city' ? cityBounds(bounds) : bounds;
  }

  protected readonly preview = computed(() => this.worldBounds(this.previewed()?.bounds));

  private readonly categoryResource = rxResource({
    stream: () => this.api.get('/catalogue/categories'),
  });
  /** Only labels depend on these, so a failure is not shown. */
  protected readonly categories = computed(() =>
    this.categoryResource.hasValue() ? this.categoryResource.value() : [],
  );

  /** Position and properties of the selected part, also when the 3D view has not loaded it. */
  protected readonly pinnedPart = rxResource({
    params: () => {
      const partId = this.part();
      return partId === undefined ? undefined : { id: this.plantId(), partId };
    },
    stream: ({ params: path }) =>
      forkJoin({
        location: this.api.get('/plants/{id}/parts/{partId}/location', { path }),
        part: this.api.get('/plants/{id}/parts/{partId}', { path }),
      }).pipe(
        // An unknown part is an answer, not a failure that could be retried.
        catchError((error: unknown) =>
          error instanceof ApiError && (error.status === 404 || error.status === 400)
            ? of(null)
            : throwError(() => error),
        ),
      ),
  });
  protected readonly partMissing = computed(
    () => this.pinnedPart.hasValue() && this.pinnedPart.value() === null,
  );

  private readonly assemblyId = computed(() => (this.part() ? undefined : this.assembly()));
  // Angular can reuse this page when only the facility in the URL changes.
  protected readonly path = linkedSignal({
    source: this.plantId,
    computation: (): readonly { id: string; code: string; name: string }[] => [],
  });
  protected readonly pinnedAssembly = linkedSignal({
    source: this.plantId,
    computation: (): Assembly | null => null,
  });
  protected readonly pathIds = computed(() => this.path().map(({ id }) => id));

  protected readonly selection = computed((): Selection | null => {
    const partId = this.part();
    if (partId !== undefined) {
      const found = this.pinnedPart.hasValue() ? this.pinnedPart.value() : null;
      return { kind: 'part', id: partId, bounds: this.worldBounds(found?.location.bounds) };
    }
    const assembly = this.pinnedAssembly();
    return (
      assembly && { kind: 'assembly', id: assembly.id, bounds: this.worldBounds(assembly.bounds) }
    );
  });

  /** Data for the inspector. The scene has it at once, otherwise the API delivers it. */
  protected readonly inspectedPart = computed((): ScenePart | null => {
    const partId = this.part();
    if (partId === undefined) return null;
    this.sceneStatus(); // Look again whenever more parts are loaded.
    const loaded = this.viewport()?.findPart(partId);
    if (
      loaded &&
      (!this.display()?.city ||
        isCityHit({ kind: 'part', id: partId, part: loaded }) === (this.site() === 'city'))
    )
      return loaded;
    const found = this.pinnedPart.hasValue() ? this.pinnedPart.value() : null;
    if (!found) return null;
    const { definition, ...instance } = found.part;
    const assembly = found.location.assemblyPath.at(-1);
    return {
      instance: { ...instance, definitionId: definition.id },
      definition,
      assembly: assembly ?? null,
    };
  });
  // findPart searches both inventories. A URL may only frame a part its site owns.
  protected readonly viewportSelection = computed(() => {
    const selection = this.selection();
    if (selection?.kind === 'part' && this.display()?.city && !this.inspectedPart()) return null;
    return selection;
  });

  protected readonly assemblyParts = computed(() => {
    const assembly = this.pinnedAssembly();
    this.sceneStatus();
    return assembly ? (this.viewport()?.partsOf(assembly.id) ?? []) : [];
  });

  constructor() {
    // The card opens the entire network. Direct city links and in-page switches frame a site.
    let previous: FacilitySite | undefined;
    effect(() => {
      if (!this.display()?.city) {
        this.pendingSite = previous = undefined;
        return;
      }
      const site = this.site();
      const ready = this.sceneStatus()?.totalParts;
      if (!ready || previous === site) return;
      const frame = previous !== undefined || site === 'city' || this.pendingSite === site;
      this.pendingSite = undefined;
      previous = site;
      if (frame && !this.part() && !this.assembly()) this.viewport()?.showSite(site);
    });
    effect((onCleanup) => {
      const plantId = this.plantId();
      const assemblyId = this.assemblyId();
      let current = true;
      onCleanup(() => (current = false));
      if (assemblyId === undefined) {
        this.pinnedAssembly.set(null);
        return;
      }
      this.directory.pathTo(plantId, assemblyId).then(
        (path) => {
          if (!current) return;
          this.pinnedAssembly.set(path.at(-1) ?? null);
          this.path.set(path);
        },
        () => {
          // The address names an assembly that does not exist or cannot be loaded.
          if (current) this.clear();
        },
      );
    });
    effect(() => {
      if (this.part() !== undefined) {
        const found = this.pinnedPart.hasValue() ? this.pinnedPart.value() : null;
        if (found) this.path.set(found.location.assemblyPath);
      } else if (this.assembly() === undefined) {
        this.path.set([]);
      }
    });
  }

  protected onStatus(status: SceneStatus): void {
    this.sceneStatus.set(status);
  }

  protected onPinned(hit: SceneHit | null): void {
    if (!hit) {
      this.clear();
      return;
    }
    const site = isCityHit(hit) ? 'city' : 'plant';
    this.navigate(
      hit.kind === 'part' ? { part: hit.id, assembly: null } : { part: null, assembly: hit.id },
      site,
    );
  }

  protected selectSite(site: FacilitySite): void {
    if (!this.sceneStatus()?.totalParts) this.pendingSite = site;
    else if (site === this.site()) this.viewport()?.showSite(site);
    this.navigate({ part: null, assembly: null }, site);
  }

  protected selectPart(id: string): void {
    this.navigate({ part: id, assembly: null });
  }

  protected selectAssembly(id: string): void {
    this.navigate({ part: null, assembly: id });
  }

  protected clear(): void {
    this.navigate({ part: null, assembly: null });
  }

  private navigate(
    queryParams: { part: string | null; assembly: string | null },
    site = this.site(),
  ): void {
    if (queryParams.part !== null || queryParams.assembly !== null) this.inspectorOpen.set(true);
    const destination = this.display()?.[site];
    const switching = destination && site !== this.site();
    void this.router.navigate(switching ? ['/plants', destination.id] : [], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: !switching,
    });
  }
}
