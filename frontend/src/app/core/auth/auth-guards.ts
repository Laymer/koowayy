import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { AuthSession } from './auth-session';
import { loginUrl } from './login-url';

/** Internal redirect marker, never sourced from the browser address. */
const sessionUnavailable = Symbol('session unavailable');

/** Allows signed-in users and sends everyone else to the login page. */
export const requireUser: CanActivateFn = async (_route, { url }) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  try {
    return (await session.restore()) !== null || loginUrl(router, url);
  } catch {
    return new RedirectCommand(loginUrl(router, url, 'unavailable'), { info: sessionUnavailable });
  }
};

/** Keeps signed-in users away from the login page. */
export const requireAnonymous: CanActivateFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  // The protected route just exhausted its retries. Wait for the user to retry that same link.
  if (router.currentNavigation()?.extras.info === sessionUnavailable) return true;
  try {
    return (await session.restore()) === null || router.parseUrl('/plants');
  } catch {
    return true; // The login page reports the problem when the user tries to sign in.
  }
};
