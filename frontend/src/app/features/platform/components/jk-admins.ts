import { Component, inject, input, output, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { AccountForm, PlatformAdmin } from '../../../core/models/platform';
import { PlatformService } from '../../../core/services/platform';
import { FieldProblem, formMessage } from '../../../core/utils/field-problem';
import { accountFormProblem, apiErrorText, serverProblem } from '../../../core/utils/platform-form';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { focusInvalidField } from '../../../shared/components/field-error/focus-invalid';
import { AccountFields } from './account-fields';
import { TempPassword } from './temp-password';

const EMPTY_ACCOUNT: AccountForm = { full_name: '', email: '', phone: '' };

interface IssuedPassword {
  title: string;
  login: string;
  password: string;
}

/** ОСИ accounts of one ЖК: list, add another, reset a password. */
@Component({
  selector: 'app-jk-admins',
  standalone: true,
  imports: [AccountFields, TempPassword, ConfirmDialog],
  template: `
    <section class="card card-pad grid gap-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="section-title">Администраторы ОСИ</h2>
          <p class="mt-1 text-brand-muted">Входят по email и паролю</p>
        </div>
        @if (!adding()) {
          <button type="button" (click)="startAdding()" class="btn btn-sm btn-outline">
            <i class="fas fa-plus" aria-hidden="true"></i>
            Добавить ОСИ
          </button>
        }
      </div>

      @if (issued(); as p) {
        <app-temp-password [title]="p.title" [login]="p.login" [password]="p.password" (closed)="issued.set(null)" />
      }
      @if (formMessage(problem()); as error) {
        <p class="note note-danger font-bold" role="alert">{{ error }}</p>
      }

      @if (adding()) {
        <form
          class="grid gap-4 rounded-lg border border-brand-line p-4"
          (submit)="$event.preventDefault(); add()"
          novalidate
        >
          <app-account-fields [(form)]="draft" [problem]="problem()" />
          <div class="flex flex-wrap gap-2.5">
            <button type="submit" [disabled]="busy()" class="btn btn-primary">
              {{ busy() ? 'Создаём…' : 'Создать учётную запись' }}
            </button>
            <button type="button" (click)="adding.set(false); problem.set(null)" class="btn btn-outline">Отмена</button>
          </div>
        </form>
      }

      @if (admins().length === 0) {
        <p class="text-brand-muted">У этого ЖК пока нет администраторов.</p>
      }
      <ul class="divide-y divide-brand-line">
        @for (a of admins(); track a.id) {
          <li class="flex flex-wrap items-center justify-between gap-3 py-4">
            <div class="min-w-0">
              <p class="font-bold">{{ a.full_name }}</p>
              <p class="break-all">{{ a.email }} · {{ a.phone }}</p>
              @if (a.must_change_password) {
                <p class="text-status-locked">Ещё не сменил временный пароль</p>
              }
            </div>
            <button
              type="button"
              (click)="askReset(a)"
              [disabled]="busy()"
              [attr.aria-label]="'Сбросить пароль: ' + a.full_name"
              class="btn btn-sm btn-outline"
            >
              Сбросить пароль
            </button>
          </li>
        }
      </ul>
    </section>

    @if (resetting(); as a) {
      <app-confirm-dialog
        title="Сбросить пароль?"
        confirmLabel="Сбросить пароль"
        (cancelled)="resetting.set(null)"
        (confirmed)="reset(a)"
      >
        Сбросить пароль для {{ a.full_name }}? Старый пароль перестанет работать.
      </app-confirm-dialog>
    }
  `,
})
export class JKAdmins {
  private platform = inject(PlatformService);

  jkId = input.required<string>();
  admins = input.required<PlatformAdmin[]>();
  /** Asks the page to reload the list after a change. */
  changed = output<void>();

  adding = signal(false);
  draft = signal<AccountForm>(EMPTY_ACCOUNT);
  busy = signal(false);
  problem = signal<FieldProblem | null>(null);
  formMessage = formMessage;
  issued = signal<IssuedPassword | null>(null);

  constructor() {
    focusInvalidField(this.problem);
  }

  startAdding(): void {
    this.draft.set(EMPTY_ACCOUNT);
    this.problem.set(null);
    this.adding.set(true);
  }

  add(): void {
    const problem = accountFormProblem(this.draft());
    if (problem) {
      this.problem.set(problem);
      return;
    }
    this.run(
      this.platform.addAdmin(this.jkId(), this.draft()),
      'Не удалось добавить администратора.',
      (res) => {
        this.adding.set(false);
        this.issued.set({
          title: `Временный пароль для ${res.admin.full_name}`,
          login: res.admin.email,
          password: res.temporary_password,
        });
      },
      serverProblem,
    );
  }

  /** Waiting for «Сбросить» in the in-app dialog. */
  resetting = signal<PlatformAdmin | null>(null);

  askReset(a: PlatformAdmin): void {
    this.resetting.set(a);
  }

  reset(a: PlatformAdmin): void {
    this.resetting.set(null);
    this.run(this.platform.resetAdminPassword(a.id), 'Не удалось сбросить пароль.', (res) => {
      this.issued.set({
        title: `Новый временный пароль для ${a.full_name}`,
        login: a.email,
        password: res.temporary_password,
      });
    });
  }

  private run<T>(
    req: Observable<T>,
    fallback: string,
    done: (res: T) => void,
    toProblem: (message: string) => FieldProblem = (message) => ({ field: null, message }),
  ): void {
    this.busy.set(true);
    this.problem.set(null);
    this.issued.set(null);
    req.subscribe({
      next: (res) => {
        this.busy.set(false);
        done(res);
        this.changed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.problem.set(toProblem(apiErrorText(err, fallback)));
      },
    });
  }
}
