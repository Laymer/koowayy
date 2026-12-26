import { ErrorHandler, inject, Injectable } from '@angular/core';
import { ErrorNotifications } from './error-notifications';

export const UNEXPECTED_ERROR_MESSAGE =
  'Something went wrong. Reload the page if the problem continues.';

/** Tells the user about unhandled errors without exposing internal details. */
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private readonly notifications = inject(ErrorNotifications);

  handleError(error: unknown): void {
    console.error(error);
    this.notifications.show(UNEXPECTED_ERROR_MESSAGE);
  }
}
