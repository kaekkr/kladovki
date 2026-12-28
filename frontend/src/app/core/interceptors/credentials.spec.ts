import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { User } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { credentialsInterceptor } from './credentials';

describe('request timeout', () => {
  let auth: AuthService;
  let answer: unknown;
  const checkSession = () => {
    answer = 'waiting';
    auth.getMe().subscribe((user) => (answer = user));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([credentialsInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => vi.useRealTimers());

  it('the first session check waits for a server that takes 45 s to start', () => {
    checkSession();
    vi.advanceTimersByTime(45_000);
    expect(answer).toBe('waiting');
    const user = { id: 'u1', role: 'resident', email: '' } as User;
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/auth/me')).flush(user);
    expect(answer).toEqual(user);
  });

  it('the first session check still ends when nothing answers', () => {
    checkSession();
    vi.advanceTimersByTime(60_000);
    expect(answer).toBeNull();
    expect(auth.unreachable()).toBe(true);
  });

  it('other requests, and later session checks, end after 30 s', () => {
    let error: unknown;
    TestBed.inject(HttpClient).get('/api/v1/rentals/my').subscribe({ error: (e) => (error = e) });
    auth.currentUser.set({ id: 'u1', role: 'resident', email: '' } as User);
    checkSession();
    vi.advanceTimersByTime(30_000);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(answer).toBeNull();
  });
});
