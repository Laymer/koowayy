import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { AuthSession } from './auth-session';
import { loginUrl } from './login-url';

/**
 * Returns to the login page when the server rejects the session of a signed-in user. Leaving the
 * current page destroys it, and with it all engineering data that it loaded.
 */
export const sessionExpiryInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  const user = session.user();

  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        const expired =
          user !== null &&
          // Ignore late responses that belong to an earlier session.
          session.user() === user &&
          error instanceof HttpErrorResponse &&
          error.status === 401 &&
          // Signing out ends here anyway, without a message about expiry.
          !request.url.endsWith('/auth/logout');
        if (expired) {
          session.clear();
          void router.navigateByUrl(loginUrl(router, router.url, 'expired'));
        }
      },
    }),
  );
};
