import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from './auth.service';
import { User } from './auth.models';
import { tokenStore } from './token-session';

describe('AuthService.getMe', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  const check = () => http.expectOne((r) => r.url.endsWith('/auth/me'));

  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => saved.set(k, v),
      removeItem: (k: string) => saved.delete(k),
    });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    tokenStore.set('saved');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('keeps the saved session when the server is down', () => {
    auth.getMe().subscribe();
    check().flush('', { status: 503, statusText: 'down' });
    expect(tokenStore.get()).toBe('saved');
    expect(auth.unreachable()).toBe(true);
  });

  it('keeps a signed-in user signed in when a background refresh fails', () => {
    const user = { id: 'u1', role: 'resident', email: '' } as User;
    auth.currentUser.set(user);
    auth.getMe().subscribe();
    check().error(new ProgressEvent('offline'));
    expect(auth.currentUser()).toEqual(user);
  });

  it('forgets the session when the server rejects it', () => {
    auth.currentUser.set({ id: 'u1', role: 'resident', email: '' } as User);
    auth.getMe().subscribe();
    check().flush('', { status: 401, statusText: 'expired' });
    expect(tokenStore.get()).toBeNull();
    expect(auth.currentUser()).toBeNull();
    expect(auth.unreachable()).toBe(false);
  });
});
