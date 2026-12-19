import { registerLocaleData } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import localeRu from '@angular/common/locales/ru';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/auth/auth.service';
import { ClientRentalDetails } from './rental-details';

registerLocaleData(localeRu);

/** Room Т-4 of the demo: 9 000 ₸ a month, overdue for 75 days, so one month does not clear the debt. */
const overdueRental = {
  id: 'r4',
  storage_id: 's4',
  storage_number: 'Т-4',
  jk_id: 'jk1',
  status: 'active',
  months: 2,
  price_per_month: 9000,
  total_paid: 18000,
  refund_pending: 0,
  starts_at: '2026-08-05T10:00:00.000Z',
  ends_at: '2026-10-05T10:00:00.000Z',
};

describe('ClientRentalDetails, overdue', () => {
  let fixture: ComponentFixture<ClientRentalDetails>;
  let el: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-19T09:00:00.000Z');
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const text = () => {
    fixture.detectChanges();
    return el.textContent!.replace(/\s+/g, ' ');
  };
  const get = (end: string) => http.expectOne((r) => r.method === 'GET' && r.url.endsWith(end));
  const open = (rental: object, tariff = 1500, status = 'active') => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'r4' }) } } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ role: 'resident', status, phone: '+77000000000' }) },
        },
      ],
    });
    fixture = TestBed.createComponent(ClientRentalDetails);
    el = fixture.nativeElement;
    http = TestBed.inject(HttpTestingController);
    get('/rentals/r4').flush(rental);
    get('/storages/s4').flush({ id: 's4', area: 6 });
    get('/jks/jk1/tariff').flush({ amount: tariff });
    text();
  };
  const press = (label: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
  };
  const openRenewal = () => {
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    text();
  };

  it('does not promise that one month clears the whole debt', () => {
    open(overdueRental);
    expect(text()).toContain('долг ≈ 22 500 ₸');
    expect(text()).toContain('продлите не меньше чем на 3 мес.');
    expect(text()).not.toContain('чтобы закрыть задолженность');

    openRenewal();
    expect(fixture.componentInstance.renewMonths()).toBe(1); // the default is unchanged
    expect(text()).toContain('К оплате9 000 ₸');
    expect(text()).toContain('5 ноября 2026');
    expect(text()).toContain('Это закроет только часть долга.');
    expect(text()).toContain('долг будет ≈ 13 200 ₸'); // 44 started days × 300 ₸
  });

  it('says when the chosen period clears everything, in the live region', () => {
    open(overdueRental);
    openRenewal();
    press('3 мес.');
    expect(text()).toContain('К оплате27 000 ₸');
    expect(text()).not.toContain('часть долга');
    expect(el.querySelector('[aria-live=polite]')!.textContent).toContain('Эта оплата закроет весь долг.');
  });

  it('counts the rest at the current tariff, as the server will', () => {
    open(overdueRental, 1000);
    openRenewal();
    expect(text()).toContain('К оплате6 000 ₸');
    expect(text()).toContain('долг будет ≈ 8 800 ₸');
  });

  it('after a partial payment reports what is still owed', () => {
    open(overdueRental);
    openRenewal();
    fixture.componentInstance.renewConsent.set(true);
    fixture.componentInstance.renew();
    get('/legal/resident_terms').flush({ version: 'v1' });
    const renewal = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/rentals/r4/renew'));
    expect(renewal.request.body).toMatchObject({ months: 1, accepted_terms_version: 'v1' });
    renewal.flush({ id: 'p1' });
    get('/rentals/r4').flush({ ...overdueRental, months: 3, total_paid: 27000, ends_at: '2026-11-05T10:00:00.000Z' });
    text();
    expect(el.querySelector('[role=status]')!.textContent).toContain('Долг закрыт частично: осталось ≈ 13');
    expect(text()).not.toContain('Аренда продлена до');
    expect(text()).toContain('продлите не меньше чем на 3 мес.');
  });

  it('sends a blocked resident to the ОСИ and offers no payment', () => {
    open(overdueRental, 1500, 'blocked');
    expect(text()).toContain('Чтобы закрыть задолженность, обратитесь в ОСИ.');
    expect(text()).not.toContain('Оплатить следующий период');
  });

  it('says nothing about debt while the rental is paid', () => {
    open({ ...overdueRental, ends_at: '2027-02-05T10:00:00.000Z' });
    openRenewal();
    expect(text()).not.toMatch(/долг/i);
  });
});
