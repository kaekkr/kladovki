import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import { User } from '../../../../core/auth/auth.models';
import { Rental } from '../../../../core/models/rental';
import { AdminRentals } from './rentals';

const rental = {
  id: 'r4', storage_id: 's4', storage_number: 'Т-4', user_name: 'Дана', user_phone: '+77009990004',
  months: 2, price_per_month: 9000, total_paid: 18000, status: 'active',
  starts_at: '2026-06-26T00:00:00Z', ends_at: '2026-08-26T00:00:00Z', created_at: '2026-06-26T00:00:00Z',
} as Rental;

async function open(url: string) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'admin/rentals', component: AdminRentals }])],
  });
  TestBed.inject(AuthService).currentUser.set({ id: 'a', role: 'admin', email: '', jk_id: 'jk' } as User);
  const harness = await RouterTestingHarness.create();
  const page = await harness.navigateByUrl(url, AdminRentals);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne((r) => r.url.endsWith('/rentals/jk/jk')).flush([rental]);
  return { page, http, harness };
}

describe('AdminRentals deep link', () => {
  it('opens the card named in ?rental= with a call button, and closing it clears the link', async () => {
    const { page, http, harness } = await open('/admin/rentals?rental=r4');
    http.expectOne((r) => r.url.endsWith('/rentals/r4')).flush(rental);
    harness.detectChanges();
    expect(page.selectedRental()?.id).toBe('r4');
    expect(harness.routeNativeElement?.querySelector('a[href="tel:+77009990004"]')).not.toBeNull();

    page.closeRental();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/admin/rentals');
    expect(page.selectedRental()).toBeNull();
  });

  it('opens nothing without a link, and says so when the link is dead', async () => {
    const { page } = await open('/admin/rentals');
    expect(page.selectedRental()).toBeNull();
    TestBed.resetTestingModule();
    const dead = await open('/admin/rentals?rental=gone');
    dead.http.expectOne((r) => r.url.endsWith('/rentals/gone')).flush('', { status: 404, statusText: 'x' });
    expect(dead.page.actionError()).toContain('Не удалось открыть');
  });
});
