import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Type, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { ClientStorages } from '../../client/pages/storages/storages';
import { AdminCharges } from './charges/charges';
import { AdminDebts } from './debts/debts';
import { AdminPayments } from './payments/payments';
import { AdminRentals } from './rentals/rentals';
import { AdminRequests } from './requests/requests';
import { AdminResidents } from './residents/residents';
import { AdminStorages } from './storages/storages';

type ListPage = { loading: WritableSignal<boolean>; error: WritableSignal<boolean> };

const people = { user_name: 'Тест', user_phone: '+77000000000', full_name: 'Тест' };
const day = new Date().toISOString();
const dates = { created_at: day, starts_at: day, ends_at: day, due_date: day };
const row = (id: string, status: string) => ({
  ...people,
  ...dates,
  id,
  status,
  number: `Т-${id}`,
  storage_number: `Т-${id}`,
  iin: `00000000000${id}`,
  type: 'early_termination',
  amount: 0,
  area: 4,
  floor: 1,
  entrance: 1,
});

/** Page, the signal with its rows, a status the page knows, and a search that only the second row matches. */
const pages: [string, Type<unknown>, string, string, string][] = [
  ['storages', AdminStorages, 'storages', 'free', 'Т-2'],
  ['rentals', AdminRentals, 'rentals', 'active', 'Т-2'],
  ['residents', AdminResidents, 'list', 'active', '000000000002'],
  ['debts', AdminDebts, 'debts', 'pending', 'Т-2'],
  ['charges', AdminCharges, 'charges', 'pending', 'Т-2'],
  ['payments', AdminPayments, 'payments', 'success', 'Т-2'],
];
/** Page, rows, the statuses of three rows, and a filter button that keeps the last two. */
const chipPages: [string, Type<unknown>, string, string[], string][] = [
  ['requests', AdminRequests, 'requests', ['open', 'done', 'done'], 'Закрытые'],
  ['residents', AdminResidents, 'list', ['active', 'blocked', 'blocked'], 'Заблокированы'],
  ['client storages', ClientStorages, 'storages', ['occupied', 'free', 'free'], 'Свободные'],
];

describe('search and filter results are announced', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal({ jk_id: 'jk1', role: 'admin' }) } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  const open = (page: Type<unknown>, rowsOf: string, rows: unknown[]) => {
    const fixture = TestBed.createComponent(page);
    fixture.detectChanges();
    const list = fixture.componentInstance as ListPage;
    (fixture.componentInstance as Record<string, WritableSignal<unknown>>)[rowsOf].set(rows);
    list.loading.set(false);
    list.error.set(false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const said = () => {
      fixture.detectChanges();
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      return el.querySelector('app-result-count [role=status]')!.textContent;
    };
    return { el, said, list };
  };

  it.each(pages)('%s: after a search', (_name, page, rowsOf, status, query) => {
    const { el, said } = open(page, rowsOf, [row('1', status), row('2', status)]);
    expect(said()).toBe('');
    const search = [...el.querySelectorAll('label')].find((l) => l.textContent?.includes('Поиск'))!.querySelector('input')!;
    const type = (text: string) => {
      search.value = text;
      search.dispatchEvent(new Event('input'));
    };
    type(query);
    expect(said()).toBe('Найдено: 1');
    type('нет такой');
    expect(said()).toBe('Ничего не найдено');
    // The list says it too, but only once aloud.
    expect([...el.querySelectorAll('[role=status]')].filter((s) => s.textContent?.trim())).toHaveLength(1);
  });

  it.each(chipPages)('%s: after a filter button', (_name, page, rowsOf, statuses, label) => {
    const { el, said } = open(page, rowsOf, statuses.map((status, i) => row(String(i + 1), status)));
    expect(said()).toBe('');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click();
    expect(said()).toBe('Найдено: 2');
  });

  it('payments: after another period, once the server answers', () => {
    const { el, said, list } = open(AdminPayments, 'payments', [row('1', 'success')]);
    const from = el.querySelector<HTMLInputElement>('input[type=date]')!;
    from.value = '2026-01-01';
    from.dispatchEvent(new Event('input'));
    from.dispatchEvent(new Event('change'));
    list.loading.set(true);
    expect(said()).toBe('');
    list.loading.set(false);
    expect(said()).toBe('Найдено: 1');
  });
});
