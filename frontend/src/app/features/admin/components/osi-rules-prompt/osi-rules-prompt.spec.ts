import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import { LegalService } from '../../../../core/services/legal';
import { OsiRulesPrompt } from './osi-rules-prompt';

describe('OsiRulesPrompt', () => {
  it('waits until a temporary password is replaced, so it never takes focus behind that dialog', () => {
    const currentUser = signal({ must_change_password: true });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser } },
        {
          provide: LegalService,
          useValue: { status: () => of({ osi_rules: { accepted: false, version: '1' } }), document: () => NEVER, get: () => NEVER },
        },
      ],
    });
    TestBed.overrideComponent(OsiRulesPrompt, { set: { imports: [], template: shown } });
    const fixture = TestBed.createComponent(OsiRulesPrompt);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('регламент');

    currentUser.set({ must_change_password: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('регламент');
  });
});

const shown = `@if (shown()) { регламент }`;
