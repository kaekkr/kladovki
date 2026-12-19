import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AdminConfirm } from '../../components/confirm-dialog/confirm';
import { EgovTestSwitch } from './egov-test-switch';

function setup(agrees: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AdminConfirm, useValue: { ask: () => Promise.resolve(agrees) } },
    ],
  });
  const fixture = TestBed.createComponent(EgovTestSwitch);
  fixture.componentRef.setInput('userId', 'u1');
  fixture.componentRef.setInput('owns', true);
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController) };
}

describe('EgovTestSwitch', () => {
  it('tells the test register that the premises were sold', async () => {
    const { fixture, http } = setup(true);
    await fixture.componentInstance.toggle();
    const sent = http.expectOne((r) => r.url.endsWith('/residents/u1/egov-test'));
    expect(sent.request.body).toEqual({ owns: false });
    sent.flush({ message: 'ok' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('при следующем входе');
  });

  it('does nothing when the ОСИ changes their mind', async () => {
    const { fixture, http } = setup(false);
    await fixture.componentInstance.toggle();
    http.expectNone(() => true);
  });
});
