import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { Login } from './login';

describe('Login offline notice', () => {
  it('goes away once the server answers that the session is over', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'login', component: Login }])],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login?offline=1', Login);
    expect(harness.routeNativeElement?.textContent).toContain('Нет связи с сервером');

    const again = await harness.navigateByUrl('/login?returnUrl=%2Fapp', Login);
    harness.detectChanges();
    expect(again).toBe(page); // the same component instance is reused
    expect(harness.routeNativeElement?.textContent).not.toContain('Нет связи с сервером');
  });
});
