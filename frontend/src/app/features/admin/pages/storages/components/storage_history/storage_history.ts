import { DatePipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { StorageHistoryItem } from '../../../../../../core/models/storage';
import { StorageService } from '../../../../../../core/services/storage';
import { formatPhone } from '../../../../../../core/utils/phone';
import { rentalProperty } from '../../../../../../core/utils/resident-display';
import { CallButton } from '../../../../../../shared/components/call-button/call-button';
import { LoadError } from '../../../../../../shared/components/load-error/load-error';

/** Who rented the unit before and who rents it now. Residents never see it. */
@Component({
  selector: 'app-storage-history',
  standalone: true,
  imports: [CallButton, DatePipe, LoadError],
  template: `
    <h3 class="mb-2 text-sm">История аренды</h3>
    @if (history.isLoading()) {
      <div class="skeleton h-20" role="status" aria-label="Загрузка истории аренды"></div>
    } @else if (history.error()) {
      <app-load-error message="Не удалось загрузить историю аренды." (retry)="history.reload()" />
    } @else {
      <ul class="grid gap-4">
        @for (h of history.value(); track h.rental_id) {
          <li class="border-t border-brand-line pt-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-bold">{{ h.user_name }}</p>
                @if (property(h); as place) {
                  <p>{{ place }}</p>
                }
                <p class="num text-brand-muted">{{ phone(h.user_phone) }}</p>
              </div>
              <app-call-button [phone]="h.user_phone" />
            </div>
            <p class="mt-2">{{ outcome(h) }}</p>
            <dl class="kv">
              <div>
                <dt>Начало</dt>
                <dd class="num">{{ h.starts_at | date: 'dd.MM.yyyy' }}</dd>
              </div>
              @if (h.outcome !== 'active') {
                <div>
                  <dt>Окончание</dt>
                  <dd class="num">{{ h.ended_at ? (h.ended_at | date: 'dd.MM.yyyy') : 'дата не записана' }}</dd>
                </div>
              }
              @if (!endMovedPaidUntil(h)) {
                <div>
                  <dt>Оплачено до</dt>
                  <dd class="num">{{ h.paid_until | date: 'dd.MM.yyyy' }}</dd>
                </div>
              }
            </dl>
          </li>
        } @empty {
          <li class="text-brand-muted">Эту кладовку ещё никто не арендовал.</li>
        }
      </ul>
    }
  `,
})
export class StorageHistory {
  private storages = inject(StorageService);

  storageId = input.required<string>();

  history = rxResource({
    params: () => this.storageId(),
    stream: ({ params }) => this.storages.history(params),
  });

  property = rentalProperty;
  phone = formatPhone;

  /** These endings cut the paid period off at the same moment: a second date would only repeat the first. */
  endMovedPaidUntil(h: StorageHistoryItem): boolean {
    return h.outcome === 'early_termination' || h.outcome === 'handed_over';
  }

  outcome(h: StorageHistoryItem): string {
    switch (h.outcome) {
      case 'active':
        return new Date(h.paid_until).getTime() < Date.now() ? 'Арендует сейчас, есть просрочка' : 'Арендует сейчас';
      case 'early_termination':
        return 'Расторгнута досрочно по заявке арендатора';
      case 'cancelled':
        return 'Отменена ОСИ';
      case 'released_for_debt':
        return 'Расторгнута за долг';
      case 'handed_over':
        return 'Передана новому арендатору';
      case 'ended':
        return 'Завершена, причина не записана';
    }
  }
}
