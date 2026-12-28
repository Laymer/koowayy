import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { AuthSession } from './auth-session';
import { loginUrl } from './login-url';

/** Marks a redirect after a failed session check. It cannot come from the address bar. */
const SESSION_UNAVAILABLE = Symbol('session unavailable');

/** Allows signed-in users and sends everyone else to the login page. */
export const requireUser: CanActivateFn = async (_route, { url }) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  try {
    return (await session.restore()) !== null || loginUrl(router, url);
  } catch {
    return new RedirectCommand(loginUrl(router, url, 'unavailable'), {
      info: SESSION_UNAVAILABLE,
    });
  }
};

/** Keeps signed-in users away from the login page. */
export const requireAnonymous: CanActivateFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  // The check has just failed. Leave the next one to the user, who can follow the retry link.
  if (router.currentNavigation()?.extras.info === SESSION_UNAVAILABLE) return true;
  try {
    return (await session.restore()) === null || router.parseUrl('/plants');
  } catch {
    return true; // The login page reports the problem when the user tries to sign in.
  }
};
