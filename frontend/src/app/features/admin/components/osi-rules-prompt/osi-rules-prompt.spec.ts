import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import { OsiRulesPrompt } from './osi-rules-prompt';

const setup = (mustChangePassword: boolean, accepted = false) => {
  const currentUser = signal({ must_change_password: mustChangePassword });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { currentUser } },
    ],
  });
  const fixture = TestBed.createComponent(OsiRulesPrompt);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne((r) => r.url.endsWith('/legal/status')).flush({ osi_rules: { accepted, version: 'v1' } });
  fixture.detectChanges();
  const dialog = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role=dialog]');
  return { fixture, http, currentUser, dialog };
};

describe('OsiRulesPrompt', () => {
  it('waits until a temporary password is replaced, so it never takes focus behind that dialog', async () => {
    const { fixture, currentUser, dialog } = setup(true);
    expect(dialog()).toBeNull();

    document.body.append(fixture.nativeElement);
    currentUser.set({ must_change_password: false });
    fixture.detectChanges();
    expect(dialog()?.textContent).toContain('Принимаю регламент');
    await vi.waitFor(() => expect(document.activeElement).toBe(dialog()));
    fixture.nativeElement.remove();
  });

  it('records the consent only after «Принимаю регламент» and then closes', () => {
    const { fixture, http, dialog } = setup(false);
    http.expectNone((r) => r.method === 'POST');
    [...dialog()!.querySelectorAll('button')].find((b) => b.textContent?.includes('Принимаю'))!.click();
    const request = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/legal/accept'));
    expect(request.request.body).toEqual({ doc: 'osi_rules', version: 'v1' });
    request.flush({ message: 'ok' });
    fixture.detectChanges();
    expect(dialog()).toBeNull();
  });

  it('stays away when the rules are already accepted', () => {
    expect(setup(false, true).dialog()).toBeNull();
  });
});
