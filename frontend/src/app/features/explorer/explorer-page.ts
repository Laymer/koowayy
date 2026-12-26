import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { WEBGL_CAPABILITY } from '../../core/configuration/webgl-capability.token';
import { ApiClient } from '../../core/http/api-client';
import { SceneHit } from '../../rendering/scene/scene-view';
import { RequestError } from '../../shared/request-error/request-error';
import { PartInspector } from './part-inspector';
import { SceneViewport } from './scene-viewport';

/** Explores one facility in 3D. The pinned part is in the address, so links to parts work. */
@Component({
  selector: 'kw-explorer-page',
  imports: [PartInspector, RequestError, RouterLink, SceneViewport],
  templateUrl: './explorer-page.html',
  styleUrl: './explorer-page.css',
})
export class ExplorerPage {
  /** Route parameter. */
  readonly plantId = input.required<string>();
  /** Query parameter with the pinned part. */
  readonly part = input<string>();

  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  protected readonly webgl = inject(WEBGL_CAPABILITY);
  protected readonly partId = computed(() => this.part() ?? null);
  protected readonly selection = signal<SceneHit | null>(null);
  protected readonly plant = rxResource({
    params: () => this.plantId(),
    stream: ({ params: id }) => this.api.get('/plants/{id}', { path: { id } }),
  });
  private readonly categoryResource = rxResource({
    stream: () => this.api.get('/catalogue/categories'),
  });
  /** Only labels depend on these, so a failure is not shown. */
  protected readonly categories = computed(() =>
    this.categoryResource.hasValue() ? this.categoryResource.value() : [],
  );

  protected pin(partId: string | null): void {
    if (partId === this.partId()) return;
    void this.router.navigate([], {
      queryParams: { part: partId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
