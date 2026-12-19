import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { SettingsService } from '../../../../../core/services/settings';
import { formatTenge } from '../../../../../core/utils/date-format';
import { tariffChanges } from '../../../../../core/utils/tariff-history';
import { LoadError } from '../../../../../shared/components/load-error/load-error';

/** Log of tariff changes: when, from what, to what. */
@Component({
  selector: 'app-tariff-history',
  standalone: true,
  imports: [DatePipe, LoadError, RouterLink],
  template: `
    <h3 class="text-base">История изменений</h3>
    @if (history.error()) {
      <app-load-error class="mt-2 block" message="Не удалось загрузить историю тарифа." (retry)="history.reload()" />
    } @else if (changes().length > 0) {
      <ul
        class="mt-2 max-h-72 divide-y divide-brand-line overflow-y-auto rounded-md border border-brand-line"
        tabindex="0"
        aria-label="История изменений тарифа"
      >
        @for (c of changes(); track c.id) {
          <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <span class="num text-brand-muted">{{ c.changedAt | date: 'dd.MM.yyyy HH:mm' }}</span>
            <span>
              @if (c.previous !== null) {
                {{ money(c.previous) }} →
              }
              <b>{{ money(c.amount) }}</b>
              @if (c.direction === 'down') {
                <span class="ml-1 font-bold text-status-locked">снижен</span>
              } @else if (c.direction === 'up') {
                <span class="ml-1 text-brand-muted">повышен</span>
              }
            </span>
          </li>
        }
      </ul>
      <p class="mt-3">
        Расчёт разницы по каждому арендатору — в разделе
        <a routerLink="/admin/requests" class="font-bold text-brand-accent underline underline-offset-3">«Заявки»</a>.
      </p>
    } @else if (!history.isLoading()) {
      <p class="mt-1 text-brand-muted">Тариф ещё не меняли.</p>
    }
  `,
})
export class TariffHistory {
  private settings = inject(SettingsService);

  jkId = input.required<string>();
  /** The saved tariff: a new value reloads the log. */
  current = input.required<number>();

  history = rxResource({
    params: () => ({ jkId: this.jkId(), current: this.current() }),
    stream: ({ params }) => this.settings.tariffHistory(params.jkId),
  });
  changes = computed(() =>
    this.history.hasValue() ? tariffChanges(this.history.value()) : [],
  );
  money = formatTenge;
}
