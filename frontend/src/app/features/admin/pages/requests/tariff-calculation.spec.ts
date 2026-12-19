import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TenantRequest } from '../../../../core/models/request';
import { extensionDays } from '../../../../core/utils/request-display';
import { TariffCalculation } from './tariff-calculation';

const request = {
  type: 'tariff_recalc', status: 'awaiting_choice', choice: '',
  old_price: 6750, new_price: 6300, amount: 728, unused_value: 10920,
  created_at: '2026-11-21T07:00:00Z', ends_before: '2027-01-09T02:11:00Z', extend_until: '2027-01-12T13:00:00Z',
} as TenantRequest;

function text(r: TenantRequest): string {
  const fixture = TestBed.createComponent(TariffCalculation);
  fixture.componentRef.setInput('request', r);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
}

describe('TariffCalculation', () => {
  it('728 ₸ at 210 ₸ a day is about 3.5 days', () => {
    expect(extensionDays(request)).toBeCloseTo(3.467, 2);
    expect(extensionDays({ amount: 728, new_price: 0 })).toBe(0);
  });

  it('shows the date, the sum it came from and the new end date', () => {
    const t = text(request);
    for (const part of ['21.11.2026', '10 920', '728', '210', '12.01.2027']) expect(t).toContain(part.replace(' ', t.includes('10 920') ? ' ' : ','));
  });

  it('names the part left from an earlier reduction', () => {
    expect(text({ ...request, amount: 1456, carried_amount: 728 })).toMatch(/\+ 728 ₸ с прошлого снижения/);
    expect(text(request)).not.toContain('прошлого снижения');
  });

  it('explains an invoice paid after the reduction', () => {
    const t = text({ ...request, late_invoice: true, amount: 5850, carried_amount: 450, unused_value: 81000 });
    expect(t).toContain('из неотвеченного перерасчёта');
    expect(t).not.toContain('прошлого снижения');
    expect(t).toContain('Счёт выставлен до снижения тарифа');
    expect(t).toContain('Оплачено по счёту');
    expect(t).not.toContain('не использовано');
  });

  it('shows no extension for a refund, and only the difference for older requests', () => {
    expect(text({ ...request, choice: 'refund' })).not.toContain('Продление');
    expect(text({ ...request, unused_value: undefined })).not.toContain('не использовано');
  });
});
