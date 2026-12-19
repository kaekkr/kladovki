import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AccountForm, CreateJKResponse, JKForm } from '../../../core/models/platform';
import { PlatformService } from '../../../core/services/platform';
import {
  apiErrorText,
  accountFormProblem,
  jkFormProblem,
  serverProblem,
} from '../../../core/utils/platform-form';
import { AccountFields } from '../components/account-fields';
import { JKFields } from '../components/jk-fields';
import { TempPassword } from '../components/temp-password';
import { focusInvalidField } from '../../../shared/components/field-error/focus-invalid';
import { FieldProblem, formMessage } from '../../../core/utils/field-problem';

const EMPTY_JK: JKForm = { name: '', address: '', cadastral_number: '' };
const EMPTY_ACCOUNT: AccountForm = { full_name: '', email: '', phone: '' };

/** Creates a ЖК together with its first ОСИ account; shows the temporary password once. */
@Component({
  selector: 'app-platform-jk-create',
  standalone: true,
  imports: [RouterLink, JKFields, AccountFields, TempPassword],
  template: `
    <div class="grid max-w-3xl gap-5">
      <div>
        <a routerLink="/platform" class="text-link">
          <i class="fas fa-arrow-left" aria-hidden="true"></i>
          Все ЖК
        </a>
        <h1 class="page-title mt-1">Новый ЖК</h1>
        <p class="mt-1 text-brand-muted">ЖК и учётная запись его администратора ОСИ</p>
      </div>

      @if (created(); as res) {
        <p class="note" role="status">ЖК «{{ res.jk.name }}» создан. Администратор ОСИ: {{ res.admin.full_name }}.</p>
        @if (!passwordSaved()) {
          <app-temp-password
            title="Временный пароль администратора ОСИ"
            [login]="res.admin.email"
            [password]="res.temporary_password"
            (closed)="passwordSaved.set(true)"
          />
        }
        <div class="flex flex-wrap gap-2.5">
          <a [routerLink]="['/platform/jks', res.jk.id]" class="btn btn-primary">Открыть ЖК</a>
          <a routerLink="/platform" class="btn btn-outline">К списку</a>
        </div>
      } @else {
        <form class="grid gap-5" (submit)="$event.preventDefault(); submit()" novalidate>
          <section class="card card-pad grid gap-4">
            <h2 class="section-title">Жилой комплекс</h2>
            <app-jk-fields [(form)]="jk" [problem]="problem()" />
          </section>

          <section class="card card-pad grid gap-4">
            <div>
              <h2 class="section-title">Администратор ОСИ</h2>
              <p class="mt-1 text-brand-muted">Пароль сгенерируется автоматически и будет показан один раз</p>
            </div>
            <app-account-fields [(form)]="admin" [problem]="problem()" />
          </section>

          @if (formMessage(problem()); as error) {
            <p class="note note-danger font-bold" role="alert">{{ error }}</p>
          }

          <button type="submit" [disabled]="saving()" class="btn btn-primary justify-self-stretch sm:justify-self-start">
            {{ saving() ? 'Создаём…' : 'Создать ЖК и учётную запись ОСИ' }}
          </button>
        </form>
      }
    </div>
  `,
})
export class PlatformJKCreate {
  private platform = inject(PlatformService);

  jk = signal<JKForm>(EMPTY_JK);
  admin = signal<AccountForm>(EMPTY_ACCOUNT);
  saving = signal(false);
  problem = signal<FieldProblem | null>(null);
  formMessage = formMessage;
  created = signal<CreateJKResponse | null>(null);
  passwordSaved = signal(false);

  constructor() {
    focusInvalidField(this.problem);
  }

  submit(): void {
    const problem = jkFormProblem(this.jk()) ?? accountFormProblem(this.admin());
    if (problem) {
      this.problem.set(problem);
      return;
    }
    this.saving.set(true);
    this.problem.set(null);
    this.platform.createJK({ ...this.jk(), admin: this.admin() }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.created.set(res);
      },
      error: (err) => {
        this.saving.set(false);
        this.problem.set(serverProblem(apiErrorText(err, 'Не удалось создать ЖК. Попробуйте ещё раз.')));
      },
    });
  }
}
