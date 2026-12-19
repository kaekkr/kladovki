import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { ShellSize } from '../../../../shared/directives/shell-size';
import { AdminBadges } from '../admin-badges';
import { AdminNav } from '../admin-nav';

/** Phones and tablets: four everyday pages and «Ещё», which opens the full menu. */
@Component({
  selector: 'app-admin-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ShellSize],
  template: `
    <nav appShellSize="shell-nav" class="shell-nav has-side-menu on-paint" aria-label="Быстрое меню">
      @for (item of items; track item.link) {
        <a [routerLink]="item.link" routerLinkActive="is-active" ariaCurrentWhenActive="page" class="nav-item">
          <i class="fas" [class]="item.icon" aria-hidden="true"></i>
          <span>{{ item.label }}</span>
          @if (item.link === '/admin/requests' && openRequests() > 0) {
            <span class="count" aria-hidden="true">{{ openRequests() }}</span>
            <span class="sr-only">, открытых: {{ openRequests() }}</span>
          }
        </a>
      }
      <button
        type="button"
        class="nav-item"
        (click)="nav.toggle()"
        aria-controls="admin-menu"
        [attr.aria-expanded]="nav.open()"
      >
        <i class="fas fa-ellipsis" aria-hidden="true"></i>
        <span>Ещё</span>
      </button>
    </nav>
  `,
})
export class AdminTabs {
  nav = inject(AdminNav);
  openRequests = inject(AdminBadges).openRequests;

  readonly items = [
    { link: '/admin/dashboard', label: 'Обзор', icon: 'fa-house' },
    { link: '/admin/storages', label: 'Кладовые', icon: 'fa-th' },
    { link: '/admin/rentals', label: 'Аренды', icon: 'fa-file-contract' },
    { link: '/admin/requests', label: 'Заявки', icon: 'fa-inbox' },
  ] as const;
}
