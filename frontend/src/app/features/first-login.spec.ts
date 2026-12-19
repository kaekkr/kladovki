import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, Type, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../core/auth/auth.service';
import { Admin } from './admin/admin';
import { Client } from './client/client';
import { PlatformLayout } from './platform/layout/platform-layout';

@Component({ template: '<h1>Данные страницы</h1>' })
class Page {
  constructor() {
    inject(HttpClient).get('/page-data').subscribe();
  }
}

describe('first login with a temporary password', () => {
  afterEach(() => document.body.replaceChildren());

  it.each<[string, Type<unknown>, string]>([
    ['ОСИ', Admin, 'admin'],
    ['resident', Client, 'resident'],
    ['platform', PlatformLayout, 'superadmin'],
  ])('%s: the page loads once the password is changed, not before', async (_name, layout, role) => {
    const user = { role, status: 'active', full_name: 'Тест', jk_id: 'jk1', phone: '+77000000000' };
    const currentUser = signal({ ...user, must_change_password: true });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'home', component: layout, children: [{ path: 'page', component: Page }] }]),
        { provide: AuthService, useValue: { currentUser } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/home/page');
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    document.body.append(harness.fixture.nativeElement);
    const http = TestBed.inject(HttpTestingController);
    const asked = () => http.match((r) => !r.url.includes('/legal/')).map((r) => r.request.url);

    expect(el.querySelector('[role=dialog]')!.textContent).toContain('Придумайте новый пароль');
    expect(asked()).toEqual([]); // the server would answer 403 to anything else
    expect(el.textContent).not.toContain('Данные страницы');
    await vi.waitFor(() => expect(el.querySelector('[role=dialog]')!.contains(document.activeElement)).toBe(true));

    currentUser.set({ ...user, must_change_password: false });
    harness.detectChanges();
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(el.textContent).toContain('Данные страницы');
    const loaded = asked();
    expect(loaded.filter((url) => url === '/page-data')).toHaveLength(1);
    // The shell appears after the navigation has ended and still loads the «Заявки» counter.
    expect(loaded.some((url) => url.endsWith('/requests/open-count'))).toBe(role === 'admin');
    expect(document.activeElement).toBe(el.querySelector('main'));
  });
});
