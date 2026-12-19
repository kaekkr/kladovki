import { Component } from '@angular/core';

import { NotificationList } from '../../../../shared/components/notification-list/notification-list';

@Component({
  selector: 'app-admin-notifications',
  standalone: true,
  imports: [NotificationList],
  template: `
    <div class="grid gap-5">
      <div>
        <h1 class="page-title">Уведомления</h1>
        <p class="mt-1 text-brand-muted">Просрочки, новые заявки и возвраты</p>
      </div>
      <app-notification-list />
    </div>
  `,
})
export class AdminNotifications {}
