import { Component, inject, input, output, signal } from '@angular/core';

import { ResidentService } from '../../../../core/services/resident';
import { AdminConfirm } from '../../components/confirm-dialog/confirm';

/**
 * Test deployments only: plays egov's part and says that a resident sold their
 * premises (or owns them again). The app finds out at the resident's next login,
 * as it will from the real register.
 */
@Component({
  selector: 'app-egov-test-switch',
  standalone: true,
  template: `
    <div class="rounded-md border border-dashed border-brand-line px-3 py-2 text-xs leading-5">
      <p class="text-brand-muted">
        Тест egov:
        <b class="text-brand-text">{{ owns() ? 'собственник' : 'больше не собственник' }}</b>
      </p>
      <button
        type="button"
        [disabled]="saving()"
        (click)="toggle()"
        class="mt-1 min-h-8 font-medium text-brand-accent hover:underline disabled:opacity-40"
      >
        {{ owns() ? 'Имитировать продажу помещения' : 'Вернуть право собственности' }}
      </button>
      @if (note()) {
        <p role="status" class="text-brand-muted">{{ note() }}</p>
      }
      @if (error()) {
        <p role="alert" class="text-status-overdue">{{ error() }}</p>
      }
    </div>
  `,
})
export class EgovTestSwitch {
  private residents = inject(ResidentService);
  private confirm = inject(AdminConfirm);

  userId = input.required<string>();
  owns = input.required<boolean>();
  changed = output<void>();

  saving = signal(false);
  note = signal('');
  error = signal('');

  async toggle(): Promise<void> {
    const owns = !this.owns();
    const ok = await this.confirm.ask({
      title: owns ? 'Вернуть право собственности?' : 'Имитировать продажу помещения?',
      message: owns
        ? 'Тестовый egov снова назовёт жителя собственником. Доступ к аренде вернётся при следующем входе жителя.'
        : 'Тестовый egov ответит, что у жителя больше нет помещения. При следующем входе житель не сможет продлевать и бронировать, а вы получите уведомление.',
      confirmLabel: owns ? 'Вернуть' : 'Имитировать',
    });
    if (!ok) return;
    this.saving.set(true);
    this.note.set('');
    this.error.set('');
    this.residents.setEgovTest(this.userId(), owns).subscribe({
      next: () => {
        this.saving.set(false);
        this.note.set('Сохранено. Сработает при следующем входе жителя.');
        this.changed.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.error || 'Не удалось сохранить');
      },
    });
  }
}
