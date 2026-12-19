import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../../../core/auth/auth.service';
import { LegalService } from '../../../../core/services/legal';
import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { AgreementView } from '../../../../shared/components/agreement/agreement';

/** Asks the ОСИ to accept the current «Регламент для ОСИ» before using the admin panel. */
@Component({
  selector: 'app-osi-rules-prompt',
  standalone: true,
  imports: [AgreementView, FocusTrap],
  template: `
    @if (shown()) {
      <div class="dialog-dim z-[70]">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="osi-rules-title"
          class="dialog dialog-wide overflow-hidden"
          appFocusTrap
        >
          <h2 id="osi-rules-title" class="section-title">Перед началом работы</h2>
          <p class="text-brand-muted">
            Ознакомьтесь с регламентом использования сервиса для ОСИ и подтвердите согласие.
          </p>
          <div
            class="min-h-0 flex-1 overflow-y-auto rounded-lg border border-brand-line p-4"
            tabindex="0"
            role="region"
            aria-label="Текст регламента"
          >
            <app-agreement doc="osi_rules" />
          </div>
          @if (error()) {
            <p role="alert" class="field-error">{{ error() }}</p>
          }
          <div class="grid gap-2.5 sm:grid-cols-2">
            <button type="button" (click)="accept()" [disabled]="saving()" class="btn btn-primary">
              Принимаю регламент
            </button>
            <button type="button" (click)="logout()" class="btn btn-outline">Выйти</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class OsiRulesPrompt {
  private legal = inject(LegalService);
  private auth = inject(AuthService);
  private router = inject(Router);

  /** Set while the current version is not yet accepted. */
  version = signal('');
  /** A temporary password is changed first: two dialogs at once would fight for focus. */
  shown = computed(() => !!this.version() && !this.auth.currentUser()?.must_change_password);
  saving = signal(false);
  error = signal<string | null>(null);

  constructor() {
    this.legal.status().subscribe({
      next: (s) => this.version.set(s.osi_rules.accepted ? '' : s.osi_rules.version),
      error: () => this.version.set(''), // never lock the panel because of a network error
    });
  }

  accept(): void {
    this.saving.set(true);
    this.legal.accept('osi_rules', this.version()).subscribe({
      next: () => {
        this.saving.set(false);
        this.version.set('');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.error || 'Не удалось сохранить согласие');
      },
    });
  }

  logout(): void {
    this.auth.logout().subscribe(() => this.router.navigate(['/login']));
  }
}
