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
    <p class="text-xs font-medium text-brand-text">История изменений</p>
    @if (history.error()) {
      <app-load-error message="Не удалось загрузить историю тарифа." (retry)="history.reload()" />
    } @else if (changes().length > 0) {
      <ul class="mt-2 max-h-60 divide-y divide-brand-line overflow-y-auto rounded-md border border-brand-line">
        @for (c of changes(); track c.id) {
          <li class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span class="text-brand-muted">{{ c.changedAt | date: 'dd.MM.yyyy HH:mm' }}</span>
            <span class="text-brand-text">
              @if (c.previous !== null) {
                {{ money(c.previous) }} →
              }
              <b>{{ money(c.amount) }}</b>
              @if (c.direction === 'down') {
                <span class="ml-1 text-status-locked">снижен</span>
              } @else if (c.direction === 'up') {
                <span class="ml-1 text-brand-muted">повышен</span>
              }
            </span>
          </li>
        }
      </ul>
      <p class="mt-2 text-xs leading-5 text-brand-muted">
        Расчёт разницы по каждому арендатору — в разделе
        <a routerLink="/admin/requests" class="text-brand-accent hover:underline">«Заявки»</a>.
      </p>
    } @else if (!history.isLoading()) {
      <p class="mt-1 text-xs text-brand-muted">Тариф ещё не меняли.</p>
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
