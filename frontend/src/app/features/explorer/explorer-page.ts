import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ApiClient } from '../../core/http/api-client';
import { RequestError } from '../../shared/request-error/request-error';

@Component({
  selector: 'kw-explorer-page',
  imports: [RequestError],
  host: { class: 'kw-page' },
  template: `
    @if (plant.error(); as error) {
      <h1>Facility</h1>
      <kw-request-error [error]="error" (retry)="plant.reload()" />
    } @else if (plant.hasValue()) {
      <h1>{{ plant.value().name }}</h1>
      <p class="kw-muted">The 3D explorer is not available yet.</p>
    } @else {
      <p class="kw-muted" role="status">Loading facility…</p>
    }
  `,
  styles: ':host { display: block; }',
})
export class ExplorerPage {
  /** Route parameter. */
  readonly plantId = input.required<string>();

  private readonly api = inject(ApiClient);

  protected readonly plant = rxResource({
    params: () => this.plantId(),
    stream: ({ params: id }) => this.api.get('/plants/{id}', { path: { id } }),
  });
}
