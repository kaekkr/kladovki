import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Type, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AdminCharges } from './charges/charges';
import { AdminDebts } from './debts/debts';
import { AdminRentals } from './rentals/rentals';
import { AdminRequests } from './requests/requests';
import { AdminResidents } from './residents/residents';

const day = new Date().toISOString();
const row = {
  id: 'r4',
  storage_number: 'Т-4',
  user_name: 'Дана',
  full_name: 'Дана',
  user_phone: '+77009990004',
  phone: '+77009990004',
  type: 'early_termination',
  status: 'open',
  created_at: day,
  starts_at: day,
  ends_at: day,
};

/** The page with one tenant in its list. */
function open(page: Type<unknown>, rows: string): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthService, useValue: { currentUser: signal({ jk_id: 'jk1', role: 'admin' }) } },
    ],
  });
  const fixture = TestBed.createComponent(page);
  const signals = fixture.componentInstance as Record<string, WritableSignal<unknown>>;
  signals[rows].set([row]);
  signals['loading'].set(false);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('tenant actions in the ОСИ lists', () => {
  it.each<[string, Type<unknown>, string]>([
    ['residents', AdminResidents, 'list'],
    ['rentals', AdminRentals, 'rentals'],
    ['charges', AdminCharges, 'charges'],
    ['debts', AdminDebts, 'debts'],
    ['requests', AdminRequests, 'requests'],
  ])('%s: «Позвонить» dials the tenant', (_name, page, rows) => {
    const call = open(page, rows).querySelector('app-call-button a');
    expect(call?.getAttribute('href')).toBe('tel:+77009990004');
    expect(call?.textContent).toContain('Позвонить');
  });

  it('debts: «Открыть» leads to the same rental as the plate', () => {
    const el = open(AdminDebts, 'debts');
    const button = [...el.querySelectorAll('td a.btn')].find((a) => a.textContent?.trim() === 'Открыть');
    expect(button?.getAttribute('aria-label')).toBe('Открыть аренду, кладовка Т-4');
    expect(button?.getAttribute('href')).toBe('/admin/rentals?rental=r4');
    expect(el.querySelector('a:has(.plate)')?.getAttribute('href')).toBe('/admin/rentals?rental=r4');
  });
});
