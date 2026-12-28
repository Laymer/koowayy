import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { retry, takeUntil, throwError, timer } from 'rxjs';
import { AuthSession } from '../auth/auth-session';
import { API_BASE } from './api-client';

// Each read gets at most four ten-second transfers and three pauses of at most five seconds.
const TIMEOUT_MS = 10_000;
const MAX_WAIT_MS = 5_000;

function backoff(error: unknown, attempt: number) {
  if (!(error instanceof HttpErrorResponse) || ![0, 502, 503, 504].includes(error.status))
    return throwError(() => error);

  // Honor both forms of Retry-After. Leave longer waits to an explicit user action.
  const value = error.headers.get('Retry-After')?.trim() ?? '';
  const after = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  if (after > MAX_WAIT_MS) return throwError(() => error);
  const jitter = 250 * 2 ** (attempt - 1) * (1 + Math.random());
  return timer(Math.max(jitter, after || 0));
}

/** Only replay application reads. Login, logout and CSRF cookie issuance run once. */
export const readRecovery: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(API_BASE + '/')) return next(request);
  const response = next(request.clone({ timeout: request.timeout ?? TIMEOUT_MS }));
  if (request.method !== 'GET' || request.url === API_BASE + '/auth/csrf') return response;
  // Unsubscription from a route or aborted chunk also cancels a pending backoff timer.
  const session = inject(AuthSession);
  return response.pipe(retry({ count: 3, delay: backoff }), takeUntil(session.readsCancelled));
};
