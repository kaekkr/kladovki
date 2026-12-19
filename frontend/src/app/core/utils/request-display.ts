import { TenantRequest } from '../models/request';

export function requestTitle(r: TenantRequest): string {
  switch (r.type) {
    case 'tariff_recalc':
      if (r.choice === 'refund') return 'Возврат разницы после снижения тарифа';
      if (r.choice === 'extend') return 'Продление срока после снижения тарифа';
      return 'Перерасчёт после снижения тарифа';
    case 'early_termination':
      return 'Досрочное завершение аренды';
    case 'payment_refund':
      return 'Возврат оплаты';
  }
}

export function requestStatusLabel(r: TenantRequest): string {
  switch (r.status) {
    case 'awaiting_choice':
      return 'Ждем вашего ответа'; // only the tenant's page shows it; the ОСИ has its own block
    case 'open':
      return 'На рассмотрении ОСИ';
    case 'rejected':
      return 'Отклонено';
    case 'done':
      if (r.type === 'tariff_recalc') {
        return r.choice === 'extend' ? 'Период продлён' : 'Возврат выполнен';
      }
      return r.type === 'payment_refund' ? 'Возврат выполнен' : 'Одобрено';
  }
}

export function needsOsiAction(r: TenantRequest): boolean {
  return r.status === 'open';
}

/**
 * A query to the tenant (extend or refund after a tariff decrease) that has not
 * been answered yet. Once answered it becomes the tenant's заявка.
 */
export function isTenantQuery(r: TenantRequest): boolean {
  return r.status === 'awaiting_choice';
}

/** The difference in days at the new price (monthly price / 30) — what the server extends by. */
export function extensionDays(r: Pick<TenantRequest, 'amount' | 'new_price'>): number {
  return r.new_price > 0 ? (r.amount * 30) / r.new_price : 0;
}
