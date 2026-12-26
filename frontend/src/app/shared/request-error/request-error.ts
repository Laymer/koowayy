import { Component, computed, input, output } from '@angular/core';
import { ApiError } from '../../core/http/api-error';

/** Explains a failed request where its data would have been, and offers to try again. */
@Component({
  selector: 'kw-request-error',
  host: { role: 'alert' },
  template: `
    <p>{{ message() }}</p>
    @if (!missing()) {
      <button type="button" class="kw-button" (click)="retry.emit()">Try again</button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--kw-space-3);
      padding: var(--kw-space-3);
      border-left: 3px solid var(--kw-color-danger);
      background: var(--kw-color-danger-surface);
    }
  `,
})
export class RequestError {
  readonly error = input.required<Error>();
  readonly retry = output();

  protected readonly missing = computed(() => {
    const error = this.error();
    // A malformed identifier in the address gives 400, and an unknown one gives 404.
    return error instanceof ApiError && (error.status === 404 || error.status === 400);
  });
  protected readonly message = computed(() => {
    if (this.missing()) return 'This item does not exist.';
    const error = this.error();
    return error instanceof ApiError && error.unavailable
      ? 'koowayy cannot be reached right now.'
      : 'The data could not be loaded.';
  });
}
