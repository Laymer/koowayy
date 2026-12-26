import { Component, computed, effect, inject, input, linkedSignal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Params, Router, RouterLink } from '@angular/router';
import { debounce, of, timer } from 'rxjs';
import { Category, DefinitionPage, Material } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { formatNumber, formatProbability, formatWeight } from '../../shared/format/format';
import { parsePage, summarizePage } from '../../shared/pagination';
import { RequestError } from '../../shared/request-error/request-error';
import { DefinitionInspector } from './definition-inspector';

const TYPING_PAUSE_MS = 250;

/**
 * Catalogue search. The address holds the filters, the page and the selected definition, so that
 * reloading, going back and sharing a link all work.
 */
@Component({
  selector: 'kw-catalogue-page',
  imports: [DefinitionInspector, ReactiveFormsModule, RequestError, RouterLink],
  templateUrl: './catalogue-page.html',
  styleUrl: './catalogue-page.css',
})
export class CataloguePage {
  /** Query parameters. */
  readonly q = input<string>();
  readonly category = input<string>();
  readonly material = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();
  readonly definition = input<string>();

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  protected readonly filters = new FormGroup({
    q: new FormControl('', { nonNullable: true }),
    category: new FormControl('', { nonNullable: true }),
    material: new FormControl('', { nonNullable: true }),
    sort: new FormControl('', { nonNullable: true }),
  });

  protected readonly categories = rxResource({
    stream: () => this.api.get('/catalogue/categories'),
    defaultValue: [] as Category[],
  });
  protected readonly materials = rxResource({
    stream: () => this.api.get('/catalogue/materials'),
    defaultValue: [] as Material[],
  });
  /** Names are missing without these lists, but the search still works. */
  protected readonly categoryList = computed(() =>
    this.categories.hasValue() ? this.categories.value() : [],
  );
  protected readonly materialList = computed(() =>
    this.materials.hasValue() ? this.materials.value() : [],
  );
  private readonly categoryNames = computed(
    () => new Map(this.categoryList().map(({ id, name }) => [id, name])),
  );

  protected readonly pageNumber = computed(() => parsePage(this.page()));
  protected readonly search = rxResource({
    params: () => ({
      q: nonEmpty(this.q()),
      categoryId: nonEmpty(this.category()),
      materialId: nonEmpty(this.material()),
      sort: this.sort() === 'code' ? ('code' as const) : undefined,
      page: this.pageNumber() - 1,
    }),
    stream: ({ params: query }) => this.api.get('/catalogue/definitions', { query }),
  });
  /** Keeps the previous results visible while the next ones load. */
  protected readonly results = linkedSignal<DefinitionPage | undefined, DefinitionPage | undefined>(
    {
      source: () => (this.search.hasValue() ? this.search.value() : undefined),
      computation: (latest, previous) => latest ?? previous?.value,
    },
  );
  protected readonly summary = computed(() => {
    const results = this.results();
    return results ? summarizePage(results) : null;
  });
  protected readonly filtered = computed(() =>
    [this.q(), this.category(), this.material()].some((filter) => nonEmpty(filter) !== undefined),
  );

  protected readonly formatNumber = formatNumber;
  protected readonly formatProbability = formatProbability;
  protected readonly formatWeight = formatWeight;

  constructor() {
    // The address changes the form, for example after going back.
    effect(() => {
      this.filters.setValue(
        {
          q: this.q() ?? '',
          category: this.category() ?? '',
          material: this.material() ?? '',
          sort: this.sort() ?? '',
        },
        { emitEvent: false },
      );
    });
    // The form changes the address. Only typing waits for a pause.
    this.filters.valueChanges
      .pipe(
        debounce(({ q }) => ((q ?? '') === (this.q() ?? '') ? of(0) : timer(TYPING_PAUSE_MS))),
        takeUntilDestroyed(),
      )
      .subscribe((filters) => {
        this.applyFilters(filters);
      });
  }

  protected submit(): void {
    this.applyFilters(this.filters.getRawValue());
  }

  protected clearFilters(): void {
    this.filters.patchValue({ q: '', category: '', material: '' });
  }

  protected retry(): void {
    this.search.reload();
    if (this.categories.error()) this.categories.reload();
    if (this.materials.error()) this.materials.reload();
  }

  protected categoryName(id: string, code: string): string {
    return this.categoryNames().get(id) ?? code;
  }

  private applyFilters(filters: Params): void {
    const queryParams: Params = { page: null };
    for (const [key, value] of Object.entries(filters)) {
      queryParams[key] = value === '' ? null : (value as string);
    }
    // Replacing avoids a history entry for every pause while typing.
    void this.router.navigate(['/catalogue'], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === '' ? undefined : value;
}
