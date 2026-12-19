import { Component, computed, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';

import { TenantRequest } from '../../../../core/models/request';
import { formatTenge } from '../../../../core/utils/date-format';
import { extensionDays } from '../../../../core/utils/request-display';

/** How the difference after a tariff reduction was calculated, so the ОСИ can check it. */
@Component({
  selector: 'app-tariff-calculation',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  template: `
    <div class="space-y-0.5 text-xs leading-5 text-brand-muted">
      @if (request().late_invoice) {
        <p>
          Счёт выставлен до снижения тарифа, оплачен
          <b class="text-brand-text">{{ request().created_at | date: 'dd.MM.yyyy' }}</b
          >: {{ money(request().old_price) }} вместо {{ money(request().new_price) }} в месяц
        </p>
      } @else {
        <p>
          Тариф снижен <b class="text-brand-text">{{ request().created_at | date: 'dd.MM.yyyy' }}</b
          >: {{ money(request().old_price) }} → {{ money(request().new_price) }} в месяц
        </p>
      }
      @if (request().unused_value; as unused) {
        <p>
          {{ request().late_invoice ? 'Оплачено по счёту' : 'На этот день не использовано' }}
          {{ money(unused) }}
          @if (request().ends_before; as until) {
            ({{ request().late_invoice ? 'аренда' : 'оплачено' }} до
            {{ until | date: 'dd.MM.yyyy' }})
          }
        </p>
        <p>
          Разница: {{ money(unused) }} × (1 − {{ request().new_price | number: '1.0-0' }} /
          {{ request().old_price | number: '1.0-0' }})
          @if (request().carried_amount; as carried) {
            + {{ money(carried) }}
            {{ request().late_invoice ? 'из неотвеченного перерасчёта' : 'с прошлого снижения' }}
          }
          =
          <b class="text-brand-text">{{ money(request().amount) }}</b>
        </p>
      } @else {
        <p>
          Разница <b class="text-brand-text">{{ money(request().amount) }}</b>
        </p>
      }
      @if (request().choice !== 'refund' && request().extend_until) {
        <p>
          Продление: {{ money(request().amount) }} ÷
          {{ request().new_price / 30 | number: '1.0-2' }} ₸ в день =
          {{ days() | number: '1.0-1' }} дн.,
          {{ request().choice === 'extend' ? 'аренда продлена до' : 'аренда будет до' }}
          <b class="text-brand-text">{{ request().extend_until | date: 'dd.MM.yyyy' }}</b>
        </p>
      }
    </div>
  `,
})
export class TariffCalculation {
  request = input.required<TenantRequest>();
  days = computed(() => extensionDays(this.request()));
  money = formatTenge;
}
