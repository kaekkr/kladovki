import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../core/auth/auth.service';
import { passwordsProblem } from '../../../core/utils/login-input';

/** Change own password (current one required). Used in profile, settings and the forced-change prompt. */
@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [FormsModule],
  template: `
    <form class="grid gap-4" (ngSubmit)="submit()">
      <label class="field">
        <span class="field-label">{{ currentLabel() }}</span>
        <input type="password" name="current" autocomplete="current-password" class="input"
          aria-describedby="change-password-error" [attr.aria-invalid]="wrong() === 'current'"
          [ngModel]="current()" (ngModelChange)="current.set($event)" />
      </label>
      <label class="field">
        <span class="field-label">Новый пароль</span>
        <input type="password" name="next" autocomplete="new-password" class="input"
          aria-describedby="change-password-hint change-password-error" [attr.aria-invalid]="wrong() === 'next'"
          [ngModel]="next()" (ngModelChange)="next.set($event)" />
        <span id="change-password-hint" class="field-hint">Минимум 6 символов</span>
      </label>
      <label class="field">
        <span class="field-label">Повторите новый пароль</span>
        <input type="password" name="repeat" autocomplete="new-password" class="input"
          aria-describedby="change-password-error" [attr.aria-invalid]="wrong() === 'repeat'"
          [ngModel]="repeat()" (ngModelChange)="repeat.set($event)" />
      </label>
      @if (error()) {
        <p id="change-password-error" role="alert" class="field-error">{{ error() }}</p>
      }
      @if (saved()) {
        <p role="status" class="note">Пароль изменён</p>
      }
      <button type="submit" [disabled]="saving()" class="btn btn-primary btn-full">
        {{ saving() ? 'Сохранение…' : 'Сохранить пароль' }}
      </button>
    </form>
  `,
})
export class ChangePassword {
  private auth = inject(AuthService);

  currentLabel = input('Текущий пароль');
  done = output<void>();

  current = signal('');
  next = signal('');
  repeat = signal('');
  saving = signal(false);
  saved = signal(false);
  error = signal<string | null>(null);
  wrong = signal<'current' | 'next' | 'repeat' | null>(null);

  submit(): void {
    this.saved.set(false);
    const problem = passwordsProblem(this.next(), this.repeat());
    if (!this.current()) {
      this.error.set('Введите текущий пароль');
      this.wrong.set('current');
      return;
    }
    if (problem) {
      this.error.set(problem);
      this.wrong.set(/совпада/.test(problem) ? 'repeat' : 'next');
      return;
    }
    this.error.set(null);
    this.wrong.set(null);
    this.saving.set(true);
    this.auth.changePassword(this.current(), this.next()).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.set(true);
        this.current.set('');
        this.next.set('');
        this.repeat.set('');
        this.done.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.error || 'Не удалось изменить пароль');
      },
    });
  }
}
