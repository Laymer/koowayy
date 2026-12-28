import { Routes } from '@angular/router';
import { requireAnonymous, requireUser } from './core/auth/auth-guards';
import { LoginPage } from './features/login/login-page';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign in · koowayy',
    canActivate: [requireAnonymous],
    // Not lazy, because signing out must close a protected page even without a connection.
    component: LoginPage,
  },
  { path: '', pathMatch: 'full', redirectTo: 'plants' },
  {
    path: '',
    canActivate: [requireUser],
    loadComponent: () => import('./core/layout/app-shell').then((m) => m.AppShell),
    children: [
      {
        path: 'plants',
        title: 'Facilities · koowayy',
        loadComponent: () => import('./features/plants/plants-page').then((m) => m.PlantsPage),
      },
      {
        path: 'plants/:plantId',
        title: 'Explorer · koowayy',
        loadComponent: () =>
          import('./features/explorer/explorer-page').then((m) => m.ExplorerPage),
      },
      {
        path: 'catalogue',
        title: 'Catalogue · koowayy',
        loadComponent: () =>
          import('./features/catalogue/catalogue-page').then((m) => m.CataloguePage),
      },
    ],
  },
  {
    path: '**',
    title: 'Page not found · koowayy',
    loadComponent: () => import('./shared/not-found/not-found-page').then((m) => m.NotFoundPage),
  },
];
