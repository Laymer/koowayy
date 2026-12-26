import { Router, UrlTree } from '@angular/router';

const HOME = '/plants';

export type LoginReason = 'expired' | 'unavailable';

/** Login page address that returns to `url` afterwards. */
export function loginUrl(router: Router, url: string, reason?: LoginReason): UrlTree {
  const target = returnTarget(url);
  return router.createUrlTree(['/login'], {
    queryParams: { reason, returnUrl: target === HOME ? undefined : target },
  });
}

/** Accepts only paths inside the application, because the value comes from the address bar. */
export function returnTarget(url: string | undefined): string {
  return url && /^\/(?![/\\])/.test(url) && !/^\/(login\b.*)?$/.test(url) ? url : HOME;
}
