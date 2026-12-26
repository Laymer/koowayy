import { Component, inject } from '@angular/core';
import { ErrorNotifications } from './error-notifications';

@Component({
  selector: 'kw-error-banner',
  template: `
    <div role="alert">
      @for (notification of errors.notifications(); track notification.id) {
        <div class="notification">
          <p>{{ notification.message }}</p>
          <button type="button" (click)="errors.dismiss(notification.id)">Dismiss</button>
        </div>
      }
    </div>
  `,
  styles: `
    .notification {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--kw-space-4);
      padding: var(--kw-space-2) var(--kw-space-4);
      border-bottom: 1px solid var(--kw-color-danger);
      background: var(--kw-color-danger-surface);
    }

    button {
      padding: var(--kw-space-1) var(--kw-space-2);
      border: 1px solid var(--kw-color-danger);
      border-radius: var(--kw-radius);
      background: transparent;
      color: var(--kw-color-text);
      font: inherit;
      cursor: pointer;
    }
  `,
})
export class ErrorBanner {
  protected readonly errors = inject(ErrorNotifications);
}
