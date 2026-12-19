import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../core/auth/auth.service';
import { FieldProblem, fieldMessage, formMessage } from '../../../core/utils/field-problem';
import { passwordsProblem } from '../../../core/utils/login-input';
import { FieldError } from '../field-error/field-error';
import { focusInvalidField } from '../field-error/focus-invalid';

type PasswordField = 'current' | 'next' | 'repeat';

/** The field a message of the form or of the server is about. */
function fieldOf(message: string): PasswordField | null {
  if (/совпада/.test(message)) return 'repeat';
  if (/текущий пароль/i.test(message)) return 'current';
  return /^Пароль/.test(message) ? 'next' : null;
}

/** Change own password (current one required). Used in profile, settings and the forced-change prompt. */
@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [FieldError, FormsModule],
  template: `
    <form class="grid gap-4" (ngSubmit)="submit()">
      <div class="field">
        <label [for]="id('current')" class="field-label">{{ currentLabel() }}</label>
        <input type="password" name="current" autocomplete="current-password" class="input" [id]="id('current')"
          [attr.aria-describedby]="id('current-error')" [attr.aria-invalid]="!!message('current')"
          [ngModel]="current()" (ngModelChange)="current.set($event)" />
        <app-field-error [id]="id('current-error')" [message]="message('current')" />
      </div>
      <div class="field">
        <label [for]="id('next')" class="field-label">Новый пароль</label>
        <input type="password" name="next" autocomplete="new-password" class="input" [id]="id('next')"
          [attr.aria-describedby]="id('next-hint') + ' ' + id('next-error')" [attr.aria-invalid]="!!message('next')"
          [ngModel]="next()" (ngModelChange)="next.set($event)" />
        <p [id]="id('next-hint')" class="field-hint">Минимум 6 символов</p>
        <app-field-error [id]="id('next-error')" [message]="message('next')" />
      </div>
      <div class="field">
        <label [for]="id('repeat')" class="field-label">Повторите новый пароль</label>
        <input type="password" name="repeat" autocomplete="new-password" class="input" [id]="id('repeat')"
          [attr.aria-describedby]="id('repeat-error')" [attr.aria-invalid]="!!message('repeat')"
          [ngModel]="repeat()" (ngModelChange)="repeat.set($event)" />
        <app-field-error [id]="id('repeat-error')" [message]="message('repeat')" />
      </div>
      @if (formMessage(problem()); as error) {
        <p role="alert" class="field-error">{{ error }}</p>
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
  problem = signal<FieldProblem<PasswordField> | null>(null);
  formMessage = formMessage;

  /** The form can be on the page twice: in the settings and in the forced-change dialog. */
  private static seq = 0;
  private readonly prefix = `password-${ChangePassword.seq++}`;

  constructor() {
    focusInvalidField(this.problem);
  }

  id(field: string): string {
    return `${this.prefix}-${field}`;
  }

  message(field: PasswordField): string | null {
    return fieldMessage(this.problem(), field);
  }

  submit(): void {
    this.saved.set(false);
    const problem = passwordsProblem(this.next(), this.repeat());
    if (!this.current()) {
      this.problem.set({ field: 'current', message: 'Введите текущий пароль' });
      return;
    }
    if (problem) {
      this.problem.set({ field: fieldOf(problem) ?? 'next', message: problem });
      return;
    }
    this.problem.set(null);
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
        const message: string = err?.error?.error || 'Не удалось изменить пароль';
        this.problem.set({ field: fieldOf(message), message });
      },
    });
  }
}
