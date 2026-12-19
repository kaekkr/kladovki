import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { nativeStartGuard } from './core/auth/native-start.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [nativeStartGuard],
    loadChildren: () => import('./features/landing/landing.routes').then((m) => m.LANDING_ROUTES),
  },
  {
    path: 'login',
    title: 'Вход',
    loadComponent: () => import('./shared/pages/login/login').then((m) => m.Login),
  },
  {
    path: 'auth/register',
    title: 'Первый вход',
    loadComponent: () => import('./shared/pages/register/register').then((m) => m.Register),
  },
  {
    path: 'terms/:doc',
    title: 'Соглашение',
    loadComponent: () => import('./shared/pages/terms/terms').then((m) => m.Terms),
  },
  {
    path: 'admin',
    canActivate: [authGuard],
    data: { role: 'admin' },
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: 'platform',
    canActivate: [authGuard],
    data: { role: 'superadmin' },
    loadChildren: () =>
      import('./features/platform/platform.routes').then((m) => m.PLATFORM_ROUTES),
  },
  {
    path: 'app',
    canActivate: [authGuard],
    data: { role: 'resident' },
    loadComponent: () => import('./features/client/client').then((m) => m.Client),
    children: [
      {
        path: '',
        loadChildren: () => import('./features/client/client.routes').then((m) => m.CLIENT_ROUTES),
      },
    ],
  },
  {
    path: '**',
    redirectTo: '',
  },
];
