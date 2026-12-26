import { Injectable, signal } from '@angular/core';

export interface ErrorNotification {
  readonly id: number;
  readonly message: string;
}

const MAX_VISIBLE = 3;

/** Errors currently shown to the user. Messages must be safe to display. */
@Injectable({ providedIn: 'root' })
export class ErrorNotifications {
  private nextId = 0;
  private readonly state = signal<readonly ErrorNotification[]>([]);

  readonly notifications = this.state.asReadonly();

  /** Shows a message. A message that is already visible is not repeated. */
  show(message: string): void {
    this.state.update((current) =>
      current.some((notification) => notification.message === message)
        ? current
        : [...current, { id: this.nextId++, message }].slice(-MAX_VISIBLE),
    );
  }

  dismiss(id: number): void {
    this.state.update((current) => current.filter((notification) => notification.id !== id));
  }
}
