import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/http/api-client';
import { FailureProbability } from '../../shared/failure-probability/failure-probability';
import { formatNumber } from '../../shared/format/format';
import { summarizePage } from '../../shared/pagination';
import { RequestError } from '../../shared/request-error/request-error';

/** Physical parts that use one catalogue definition. */
@Component({
  selector: 'kw-occurrence-list',
  imports: [FailureProbability, RequestError, RouterLink],
  templateUrl: './occurrence-list.html',
  styleUrl: './occurrence-list.css',
})
export class OccurrenceList {
  readonly definitionId = input.required<string>();

  private readonly api = inject(ApiClient);
  /** Zero-based, and back to the start for another definition. */
  protected readonly page = linkedSignal({ source: this.definitionId, computation: () => 0 });

  protected readonly occurrences = rxResource({
    params: () => ({ id: this.definitionId(), page: this.page() }),
    stream: ({ params: { id, page } }) =>
      this.api.get('/catalogue/definitions/{id}/instances', { path: { id }, query: { page } }),
  });
  protected readonly summary = computed(() =>
    this.occurrences.hasValue() ? summarizePage(this.occurrences.value()) : null,
  );
  protected readonly formatNumber = formatNumber;
}
