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
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { WebglSupport } from '../../core/configuration/webgl-support';
import { Assembly } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { ApiError } from '../../core/http/api-error';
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
  private readonly sceneStatus = signal<SceneStatus | null>(null);

  protected readonly plant = rxResource({
    params: () => this.plantId(),
    stream: ({ params: id }) => this.viewers.plant(id),
  });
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
      return { kind: 'part', id: partId, bounds: found?.location.bounds ?? null };
    }
    const assembly = this.pinnedAssembly();
    return assembly && { kind: 'assembly', id: assembly.id, bounds: assembly.bounds };
  });

  /** Data for the inspector. The scene has it at once, otherwise the API delivers it. */
  protected readonly inspectedPart = computed((): ScenePart | null => {
    const partId = this.part();
    if (partId === undefined) return null;
    this.sceneStatus(); // Look again whenever more parts are loaded.
    const loaded = this.viewport()?.findPart(partId);
    if (loaded) return loaded;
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
  protected readonly assemblyParts = computed(() => {
    const assembly = this.pinnedAssembly();
    this.sceneStatus();
    return assembly ? (this.viewport()?.partsOf(assembly.id) ?? []) : [];
  });

  constructor() {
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
    if (!hit) this.clear();
    else if (hit.kind === 'part') this.selectPart(hit.id);
    else this.selectAssembly(hit.id);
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

  private navigate(queryParams: { part: string | null; assembly: string | null }): void {
    if (queryParams.part !== null || queryParams.assembly !== null) this.inspectorOpen.set(true);
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
