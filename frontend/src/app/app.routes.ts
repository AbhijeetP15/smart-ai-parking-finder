import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Smart Parking Finder',
    loadComponent: () => import('./finder/finder.page').then((m) => m.FinderPage),
  },
  {
    path: 'lot/:id',
    title: 'Parking lot · Smart Parking Finder',
    loadComponent: () => import('./lot-detail/lot-detail.page').then((m) => m.LotDetailPage),
  },
  // Old links from v1
  { path: 'parking/:id', redirectTo: 'lot/:id' },
  { path: '**', redirectTo: '' },
];
