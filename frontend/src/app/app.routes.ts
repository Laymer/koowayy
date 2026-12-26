import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'plants' },
  {
    path: 'plants',
    title: 'Facilities · koowayy',
    loadComponent: () => import('./features/plants/plants-page').then((m) => m.PlantsPage),
  },
  {
    path: 'catalogue',
    title: 'Catalogue · koowayy',
    loadComponent: () => import('./features/catalogue/catalogue-page').then((m) => m.CataloguePage),
  },
  {
    path: '**',
    title: 'Page not found · koowayy',
    loadComponent: () => import('./shared/not-found/not-found-page').then((m) => m.NotFoundPage),
  },
];
