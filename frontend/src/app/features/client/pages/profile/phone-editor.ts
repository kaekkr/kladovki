import { Component, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { formatPhone, normalizePhone, phoneProblem } from '../../../../core/utils/phone';
import { ProfilePhoneService } from './profile-phone.service';

/** Profile row «Телефон» with «Изменить»: the number Kaspi invoices go to by default. */
@Component({
  selector: 'app-phone-editor',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-x-3 py-3">
      <div class="min-w-0">
        <p class="text-xs text-brand-muted">Телефон (на него приходит счёт Kaspi)</p>
        <p class="num font-bold">{{ phone() ? display(phone()) : 'Не указан' }}</p>
      </div>
      @if (!editing()) {
        <button type="button" (click)="open()" aria-label="Изменить телефон" class="text-link">Изменить</button>
      }
    </div>
    @if (saved()) {
      <p role="status" class="note">Номер сохранён</p>
    }
    @if (editing()) {
      <form class="grid gap-4" (ngSubmit)="save()">
        <div class="field">
          <label for="profile-phone" class="field-label">Новый номер</label>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            placeholder="+7 777 000 00 00"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
            class="input num"
          />
        </div>
        <div class="field">
          <label for="profile-phone-password" class="field-label">Текущий пароль</label>
          <input
            id="profile-phone-password"
            name="current_password"
            type="password"
            autocomplete="current-password"
            [ngModel]="password()"
            (ngModelChange)="password.set($event)"
            class="input"
          />
        </div>
        @if (error()) {
          <p role="alert" class="field-error">{{ error() }}</p>
        }
        <div class="flex flex-wrap gap-2.5">
          <button type="submit" [disabled]="saving()" class="btn btn-primary flex-1">
            {{ saving() ? 'Сохранение…' : 'Сохранить' }}
          </button>
          <button type="button" (click)="editing.set(false)" class="btn btn-outline flex-1">Отмена</button>
        </div>
      </form>
    }
  `,
})
export class PhoneEditor {
  private service = inject(ProfilePhoneService);

  phone = input<string>('');

  editing = signal(false);
  draft = signal('');
  password = signal('');
  saving = signal(false);
  saved = signal(false);
  error = signal<string | null>(null);
  display = formatPhone;

  open(): void {
    this.draft.set(this.phone() ? formatPhone(this.phone()) : '');
    this.password.set('');
    this.error.set(null);
    this.saved.set(false);
    this.editing.set(true);
  }

  save(): void {
    const problem = phoneProblem(this.draft());
    const phone = normalizePhone(this.draft());
    if (problem || !phone) {
      this.error.set(problem);
      return;
    }
    if (!this.password()) {
      this.error.set('Введите текущий пароль');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.service.updatePhone(phone, this.password()).subscribe({
      next: () => {
        this.password.set('');
        this.saving.set(false);
        this.editing.set(false);
        this.saved.set(true);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(
          err.status === 404 || err.status === 405
            ? 'Изменить номер в приложении пока нельзя — обратитесь в ОСИ. Номер для оплаты можно указать на экране оплаты.'
            : err.error?.error || 'Не удалось сохранить номер',
        );
      },
    });
  }
}
