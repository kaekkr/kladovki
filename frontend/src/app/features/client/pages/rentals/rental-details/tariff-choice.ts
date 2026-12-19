import { Component, input, output, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';

import { TenantRequest } from '../../../../../core/models/request';
import { ConfirmDialog } from '../../../../../shared/components/confirm-dialog/confirm-dialog';
import { Money } from '../../../../../shared/components/money/money';

type Choice = 'extend' | 'refund';

/**
 * After a tariff decrease the tenant picks: a longer free period or money back.
 * Both are irreversible, so the result is shown up front and confirmed in a dialog.
 */
@Component({
  selector: 'app-tariff-choice',
  standalone: true,
  imports: [Money, ConfirmDialog, DatePipe, DecimalPipe],
  template: `
    <section class="card overflow-hidden border-2 border-status-locked">
      <div class="bg-warn-soft px-5 py-4">
        <h2 class="section-title">Тариф снижен — выберите, что вам удобнее</h2>
        <p class="mt-2">
          @if (request().late_invoice) {
            Счёт был выставлен до снижения тарифа: {{ request().old_price | number: '1.0-0' }}&nbsp;₸ в
            месяц вместо {{ request().new_price | number: '1.0-0' }}&nbsp;₸. Разница — ваша.
          } @else {
            {{ request().created_at | date: 'd MMMM y' }} цена кладовки снизилась с
            {{ request().old_price | number: '1.0-0' }}&nbsp;₸ до
            {{ request().new_price | number: '1.0-0' }}&nbsp;₸ в месяц.
          }
          @if (request().carried_amount; as carried) {
            Сумма включает {{ carried | number: '1.0-0' }}&nbsp;₸{{
              request().late_invoice ? ', по которым вы ещё не ответили' : ' с прошлого снижения'
            }}.
          }
          Сумма от даты ответа не зависит.
        </p>
      </div>
      <div class="grid gap-3 p-5">
        <p>
          Разница: <b class="figure num"><app-money [value]="request().amount" /></b>
        </p>
        <button type="button" [disabled]="busy()" (click)="pending.set('extend')" class="btn btn-outline min-h-16">
          <span>
            Продлить срок бесплатно
            @if (request().extend_until; as until) {
              <span class="block font-normal">до {{ until | date: 'd MMMM y' }}</span>
            }
          </span>
        </button>
        <button type="button" [disabled]="busy()" (click)="pending.set('refund')" class="btn btn-outline min-h-16">
          <span>
            Вернуть <span class="num"><app-money [value]="request().amount" /></span>
            <span class="block font-normal">деньги вернёт ОСИ</span>
          </span>
        </button>
        <p><b>Выберите один вариант — изменить выбор потом нельзя.</b></p>
        <p class="text-brand-muted">
          Сейчас аренда до {{ endsAt() | date: 'd MMMM y' }}. Деньги возвращает ОСИ самостоятельно (на
          счёт, наличными и т.д.).
        </p>
      </div>
    </section>

    @if (pending(); as p) {
      <app-confirm-dialog
        [title]="p === 'extend' ? 'Продлить срок бесплатно?' : 'Вернуть деньги?'"
        [confirmLabel]="p === 'extend' ? 'Да, продлить' : 'Да, вернуть'"
        [busy]="busy()"
        (confirmed)="confirm(p)"
        (cancelled)="pending.set(null)"
      >
        @if (p === 'extend') {
          Аренда продлится
          @if (request().extend_until; as until) {
            до <b class="text-brand-text">{{ until | date: 'd MMMM y' }}</b>
          }
          без оплаты. Деньги при этом не возвращаются.
        } @else {
          ОСИ вернёт вам <b class="text-brand-text"><app-money [value]="request().amount" /></b>.
          Срок аренды не изменится — до {{ endsAt() | date: 'd MMMM y' }}.
        }
      </app-confirm-dialog>
    }
  `,
})
export class TariffChoice {
  request = input.required<TenantRequest>();
  endsAt = input.required<string>();
  busy = input(false);
  choose = output<Choice>();

  pending = signal<Choice | null>(null);

  confirm(choice: Choice): void {
    this.pending.set(null);
    this.choose.emit(choice);
  }
}
