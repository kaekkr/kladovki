import { describe, expect, it } from 'vitest';

import { HttpErrorResponse } from '@angular/common/http';

import { attachesToken, rotatedToken, sessionEnded, usesTokenAuth } from './token-session';

describe('token session (mobile app)', () => {
  const api = 'https://kladovki.onrender.com/api/v1';

  it('uses a bearer token only when the app runs on another origin than the API', () => {
    expect(usesTokenAuth(api, 'https://localhost')).toBe(true); // Capacitor Android
    expect(usesTokenAuth(api, 'capacitor://localhost')).toBe(true); // Capacitor iOS
    expect(usesTokenAuth(api, 'https://kladovki.onrender.com')).toBe(false); // website: HttpOnly cookie
  });

  it('never sends the token to other hosts', () => {
    expect(attachesToken(`${api}/rentals/my`, api)).toBe(true);
    expect(attachesToken('https://api.qrserver.com/v1/create-qr-code/', api)).toBe(false);
    expect(attachesToken('https://kladovki.onrender.com.evil.kz/api/v1/x', api)).toBe(false);
  });

  // A password change revokes every session; the server hands the app a new token.
  it('keeps the fresh token after a password change only in the mobile app', () => {
    expect(rotatedToken({ access_token: 'new' }, true)).toBe('new');
    expect(rotatedToken({ access_token: 'new' }, false)).toBeNull();
    expect(rotatedToken({}, true)).toBeNull();
  });
});

describe('sessionEnded', () => {
  it('is true only when the server says so, never on an outage', () => {
    const failed = (status: number) => new HttpErrorResponse({ status });
    expect([401, 403, 404].map((s) => sessionEnded(failed(s)))).toEqual([true, true, true]);
    expect([0, 500, 502, 503].map((s) => sessionEnded(failed(s)))).toEqual([false, false, false, false]);
    expect(sessionEnded(new Error('x'))).toBe(false);
  });
});
