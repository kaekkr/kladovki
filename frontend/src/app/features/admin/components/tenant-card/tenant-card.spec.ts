import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Rental } from '../../../../core/models/rental';
import { TenantCard } from './tenant-card';

const rental = {
  id: 'r6',
  storage_number: 'Т-6',
  user_name: 'Самат Уезжающий',
  user_phone: '+77009990006',
  owner_type: 'person',
  premises_kind: 'flat',
  premises_number: '71',
  status: 'active',
} as Rental;

const choice = { request_id: 'q', old_price: 6750, new_price: 6300, amount: 728, created_at: '2026-11-21T07:00:00Z' };

function render(r: Rental): HTMLElement {
  const fixture = TestBed.createComponent(TenantCard);
  fixture.componentRef.setInput('rental', r);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('TenantCard', () => {
  it('shows name, apartment and a call button', () => {
    const el = render(rental);
    expect(el.textContent).toContain('Самат Уезжающий');
    expect(el.textContent).toContain('Кв. 71');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('tel:+77009990006');
    expect(el.textContent).not.toContain('Ждем ответа');
  });

  it('says that a decision is awaited after a tariff reduction, and since when', () => {
    const text = render({ ...rental, tariff_choice: choice }).textContent ?? '';
    expect(text).toContain('Ждем ответа арендатора');
    expect(text).toContain('21.11.2026');
    expect(text).toContain('728');
  });

  it('awaits nothing once the rental is over', () => {
    expect(render({ ...rental, status: 'cancelled', tariff_choice: choice }).textContent).not.toContain('Ждем ответа');
  });

  it('warns about a former owner', () => {
    expect(render({ ...rental, ownership_lost: true }).textContent).toContain('больше не собственник');
  });
});
