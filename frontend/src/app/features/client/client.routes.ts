import { Routes } from '@angular/router';

export const CLIENT_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Главная',
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.ClientDashboard),
  },
  {
    path: 'storages',
    title: 'Кладовки',
    loadComponent: () => import('./pages/storages/storages').then((m) => m.ClientStorages),
  },
  {
    path: 'storages/:id',
    title: 'Кладовка',
    loadComponent: () =>
      import('./pages/storages/storage-details/storage-details').then(
        (m) => m.ClientStorageDetails,
      ),
  },
  {
    path: 'rentals',
    title: 'Аренды',
    loadComponent: () => import('./pages/rentals/rentals').then((m) => m.ClientRentals),
  },
  {
    path: 'rentals/:id',
    title: 'Аренда',
    loadComponent: () =>
      import('./pages/rentals/rental-details/rental-details').then((m) => m.ClientRentalDetails),
  },
  {
    path: 'payments',
    title: 'Платежи',
    loadComponent: () => import('./pages/payments/payments').then((m) => m.ClientPayments),
  },
  {
    path: 'notifications',
    title: 'Уведомления',
    loadComponent: () =>
      import('./pages/notifications/notifications').then((m) => m.ClientNotifications),
  },
  {
    path: 'profile',
    title: 'Профиль',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ClientProfile),
  },
];
