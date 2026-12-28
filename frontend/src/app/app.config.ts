import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  Injector,
  provideBrowserGlobalErrorListeners,
  provideEnvironmentInitializer,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { sessionExpiryInterceptor } from './core/auth/session-expiry-interceptor';
import { readRecovery } from './core/http/read-recovery';
import { GlobalErrorHandler } from './core/errors/global-error-handler';
import { prepareFacility } from './features/explorer/prepare-facility';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Angular sends the XSRF-TOKEN cookie as an X-XSRF-TOKEN header by default.
    provideHttpClient(withInterceptors([sessionExpiryInterceptor, readRecovery])),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    // A link to a facility loads its 3D view while Angular still starts the page.
    provideEnvironmentInitializer(() => {
      const plantId = /^\/plants\/([\w-]+)$/.exec(location.pathname)?.[1];
      if (plantId) void prepareFacility(inject(Injector), plantId);
    }),
  ],
};
