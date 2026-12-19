import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { Register } from './register';

describe('Register consent', () => {
  let http: HttpTestingController;
  let page: Register;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'app', children: [] }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    page = TestBed.createComponent(Register).componentInstance;
    page.fullName.set('Новый Житель');
    page.iin.set('990101310001');
    page.phone.set('+77009990032');
    page.password.set('test1234');
    page.passwordRepeat.set('test1234');
    page.acceptedRules.set(true);
    page.register();
  });

  it('waits for the agreement version instead of sending an empty one', () => {
    http.expectNone((r) => r.url.endsWith('/auth/register'));
    http.expectOne((r) => r.url.endsWith('/legal/resident_terms')).flush({ version: 'v7' });
    const sent = http.expectOne((r) => r.url.endsWith('/auth/register'));
    expect(sent.request.body.accepted_terms_version).toBe('v7');
  });

  it('shows an error and lets the user retry when the version cannot be loaded', () => {
    http
      .expectOne((r) => r.url.endsWith('/legal/resident_terms'))
      .flush('', { status: 503, statusText: 'x' });
    expect(page.errorMessage()).toContain('Попробуйте позже');
    expect(page.loading()).toBe(false);
    page.register();
    http.expectOne((r) => r.url.endsWith('/legal/resident_terms')).flush({ version: 'v7' });
    http.expectOne((r) => r.url.endsWith('/auth/register'));
  });
});
