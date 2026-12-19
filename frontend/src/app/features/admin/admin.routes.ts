import { Routes } from '@angular/router';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./admin').then((m) => m.Admin),
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'dashboard',
        title: 'Обзор',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.AdminDashboard),
      },
      {
        path: 'storages',
        title: 'Кладовые',
        loadComponent: () => import('./pages/storages/storages').then((m) => m.AdminStorages),
      },
      {
        path: 'rentals',
        title: 'Аренды',
        loadComponent: () => import('./pages/rentals/rentals').then((m) => m.AdminRentals),
      },
      {
        path: 'notifications',
        title: 'Уведомления',
        loadComponent: () =>
          import('./pages/notifications/notifications').then((m) => m.AdminNotifications),
      },
      {
        path: 'residents',
        title: 'Жители',
        loadComponent: () => import('./pages/residents/residents').then((m) => m.AdminResidents),
      },
      {
        path: 'requests',
        title: 'Заявки',
        loadComponent: () => import('./pages/requests/requests').then((m) => m.AdminRequests),
      },
      {
        path: 'payments',
        title: 'Платежи',
        loadComponent: () => import('./pages/payments/payments').then((m) => m.AdminPayments),
      },
      {
        path: 'charges',
        title: 'Начисления',
        loadComponent: () => import('./pages/charges/charges').then((m) => m.AdminCharges),
      },
      {
        path: 'debts',
        title: 'Задолженности',
        loadComponent: () => import('./pages/debts/debts').then((m) => m.AdminDebts),
      },
      {
        path: 'settings',
        title: 'Настройки',
        loadComponent: () => import('./pages/settings/settings').then((m) => m.AdminSettingsPage),
      },
    ],
  },
];
