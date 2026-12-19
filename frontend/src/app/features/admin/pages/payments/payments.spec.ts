import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { signal } from '@angular/core';

import { AuthService } from '../../../../core/auth/auth.service';
import { AdminPayments } from './payments';

describe('AdminPayments', () => {
  it('shows the list again after «Повторить» succeeds', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: signal({ jk_id: 'jk1' }) } },
      ],
    });
    const fixture = TestBed.createComponent(AdminPayments);
    const http = TestBed.inject(HttpTestingController);
    const isList = (r: { url: string }) => r.url.endsWith('/payments/jk/jk1');

    http.expectOne(isList).flush({ error: 'x' }, { status: 500, statusText: 'Error' });
    expect(fixture.componentInstance.error()).toBe(true);

    fixture.componentInstance.loadPayments();
    http.expectOne(isList).flush([]);
    expect(fixture.componentInstance.error()).toBe(false);
  });
});
