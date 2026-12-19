import { Component, model } from '@angular/core';

import { AccountForm } from '../../../core/models/platform';

/** Full name, email and phone of an ОСИ account (two-way bound, updated immutably). */
@Component({
  selector: 'app-account-fields',
  standalone: true,
  template: `
    <div class="grid gap-4">
      <div class="field">
        <label [for]="id('name')" class="field-label">ФИО *</label>
        <input
          [id]="id('name')"
          type="text"
          maxlength="255"
          autocomplete="off"
          class="input"
          [value]="form().full_name"
          (input)="set('full_name', $event)"
          placeholder="Иванов Иван"
        />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="field">
          <label [for]="id('email')" class="field-label"
            >Email (логин) *</label
          >
          <input
            [id]="id('email')"
            type="email"
            inputmode="email"
            maxlength="255"
            autocomplete="off"
            class="input"
            [value]="form().email"
            (input)="set('email', $event)"
            placeholder="osi@example.kz"
          />
        </div>
        <div class="field">
          <label [for]="id('phone')" class="field-label">Телефон *</label>
          <input
            [id]="id('phone')"
            type="tel"
            inputmode="tel"
            maxlength="50"
            autocomplete="off"
            class="input"
            [value]="form().phone"
            (input)="set('phone', $event)"
            placeholder="+7 701 123 45 67"
          />
        </div>
      </div>
    </div>
  `,
})
export class AccountFields {
  form = model.required<AccountForm>();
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
