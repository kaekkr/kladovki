import { Component, input, model } from '@angular/core';

import { AccountForm } from '../../../core/models/platform';
import { FieldError } from '../../../shared/components/field-error/field-error';
import { FieldProblem, fieldMessage } from '../../../core/utils/field-problem';

/** Full name, email and phone of an ОСИ account (two-way bound, updated immutably). */
@Component({
  selector: 'app-account-fields',
  standalone: true,
  imports: [FieldError],
  template: `
    <div class="grid gap-4">
      <div class="field">
        <label [for]="id('name')" class="field-label">ФИО *</label>
        <input
          [id]="id('name')"
          [attr.aria-invalid]="!!message('full_name')"
          [attr.aria-describedby]="id('name-error')"
          type="text"
          maxlength="255"
          autocomplete="off"
          class="input"
          [value]="form().full_name"
          (input)="set('full_name', $event)"
          placeholder="Иванов Иван"
        />
        <app-field-error [id]="id('name-error')" [message]="message('full_name')" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="field">
          <label [for]="id('email')" class="field-label"
            >Email (логин) *</label
          >
          <input
            [id]="id('email')"
            [attr.aria-invalid]="!!message('email')"
            [attr.aria-describedby]="id('email-error')"
            type="email"
            inputmode="email"
            maxlength="255"
            autocomplete="off"
            class="input"
            [value]="form().email"
            (input)="set('email', $event)"
            placeholder="osi@example.kz"
          />
          <app-field-error [id]="id('email-error')" [message]="message('email')" />
        </div>
        <div class="field">
          <label [for]="id('phone')" class="field-label">Телефон *</label>
          <input
            [id]="id('phone')"
            [attr.aria-invalid]="!!message('phone')"
            [attr.aria-describedby]="id('phone-error')"
            type="tel"
            inputmode="tel"
            maxlength="50"
            autocomplete="off"
            class="input"
            [value]="form().phone"
            (input)="set('phone', $event)"
            placeholder="+7 701 123 45 67"
          />
          <app-field-error [id]="id('phone-error')" [message]="message('phone')" />
        </div>
      </div>
    </div>
  `,
})
export class AccountFields {
  form = model.required<AccountForm>();
  problem = input<FieldProblem | null>(null);

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }
  private static seq = 0;
  private readonly prefix = `acc-${AccountFields.seq++}`;

  id(field: string): string {
    return `${this.prefix}-${field}`;
  }

  set(field: keyof AccountForm, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.form.set({ ...this.form(), [field]: value });
  }
}
