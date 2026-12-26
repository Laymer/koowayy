import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthSession } from './auth-session';
import { loginUrl } from './login-url';

/** Allows signed-in users and sends everyone else to the login page. */
export const requireUser: CanActivateFn = async (_route, { url }) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  try {
    return (await session.restore()) !== null || loginUrl(router, url);
  } catch {
    return loginUrl(router, url, 'unavailable');
  }
};

/** Keeps signed-in users away from the login page. */
export const requireAnonymous: CanActivateFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  try {
    return (await session.restore()) === null || router.parseUrl('/plants');
  } catch {
    return true; // The login page reports the problem when the user tries to sign in.
  }
};
