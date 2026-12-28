import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  ErrorHandler,
  provideBrowserGlobalErrorListeners,
  provideEnvironmentInitializer,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { sessionExpiryInterceptor } from './core/auth/session-expiry-interceptor';
import { GlobalErrorHandler } from './core/errors/global-error-handler';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Angular sends the XSRF-TOKEN cookie as an X-XSRF-TOKEN header by default.
    provideHttpClient(withInterceptors([sessionExpiryInterceptor])),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    // Load the viewer code during startup. The address identifies one inventory, so wait
    // for the protected lookup before allocating a renderer or requesting either scene.
    provideEnvironmentInitializer(() => {
      if (/^\/plants\/[\w-]+$/.test(location.pathname))
        void import('./features/explorer/explorer-page').catch(() => undefined);
    }),
  ],
};
