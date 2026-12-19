import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PlatformJK } from '../../../core/models/platform';
import { PlatformService } from '../../../core/services/platform';
import { apiErrorText } from '../../../core/utils/platform-form';
import { LoadError } from '../../../shared/components/load-error/load-error';

/** All ЖК on the platform with their counts. */
@Component({
  selector: 'app-platform-jk-list',
  standalone: true,
  imports: [RouterLink, LoadError],
  template: `
    <div class="grid gap-5">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="page-title">Жилые комплексы</h1>
          <p class="mt-1 text-brand-muted">ЖК на платформе и их администраторы ОСИ</p>
        </div>
        <a routerLink="/platform/jks/new" class="btn btn-primary">
          <i class="fas fa-plus" aria-hidden="true"></i>
          Создать ЖК
        </a>
      </div>

      @if (loading()) {
        <div class="grid gap-3" role="status" aria-label="Загрузка">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton h-28"></div>
          }
        </div>
      } @else if (error(); as message) {
        <app-load-error [message]="message" (retry)="load()" />
      } @else if (jks().length === 0) {
        <div class="card empty">Пока нет ни одного ЖК. Создайте первый — вместе с учётной записью ОСИ.</div>
      } @else {
        <ul class="card divide-y divide-brand-line overflow-hidden">
          @for (jk of jks(); track jk.id) {
            <li>
              <a
                [routerLink]="['/platform/jks', jk.id]"
                class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 px-5 py-4 hover:bg-brand-elevated focus-visible:outline-offset-[-4px] lg:grid-cols-[minmax(0,1fr)_auto_auto]"
              >
                <span class="min-w-0">
                  <span class="block break-words text-base font-bold">{{ jk.name }}</span>
                  <span class="block break-words">{{ jk.address }}</span>
                  <span class="block break-words text-xs text-brand-muted">
                    Кадастровый №: {{ jk.cadastral_number || 'не указан' }}
                  </span>
                </span>
                <span class="col-span-2 row-start-2 flex flex-wrap gap-x-6 gap-y-1 text-xs lg:col-span-1 lg:row-start-1">
                  <span>Кладовок: <b class="num">{{ jk.storages_count }}</b></span>
                  <span>ОСИ: <b class="num">{{ jk.admins_count }}</b></span>
                  <span>Жителей: <b class="num">{{ jk.residents_count }}</b></span>
                </span>
                <i class="fas fa-chevron-right" aria-hidden="true"></i>
              </a>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class PlatformJKList {
  private platform = inject(PlatformService);

  jks = signal<PlatformJK[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.platform.listJKs().subscribe({
      next: (list) => {
        this.jks.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(apiErrorText(err, 'Не удалось загрузить список ЖК.'));
        this.loading.set(false);
      },
    });
  }
}
