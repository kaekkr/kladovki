import { Component, input, model } from '@angular/core';

import { JKForm } from '../../../core/models/platform';
import { FieldError } from '../../../shared/components/field-error/field-error';
import { FieldProblem, fieldMessage } from '../../../core/utils/field-problem';

/** Name, address and cadastral number of a ЖК (two-way bound, updated immutably). */
@Component({
  selector: 'app-jk-fields',
  standalone: true,
  imports: [FieldError],
  template: `
    <div class="grid gap-4">
      <div class="field">
        <label for="jk-name" class="field-label">Название ЖК *</label>
        <input
          id="jk-name"
          [attr.aria-invalid]="!!message('name')"
          aria-describedby="jk-name-error"
          type="text"
          maxlength="255"
          class="input"
          [value]="form().name"
          (input)="set('name', $event)"
          placeholder="ЖК «Пример»"
        />
        <app-field-error id="jk-name-error" [message]="message('name')" />
      </div>
      <div class="field">
        <label for="jk-address" class="field-label">Адрес *</label>
        <input
          id="jk-address"
          [attr.aria-invalid]="!!message('address')"
          aria-describedby="jk-address-error"
          type="text"
          maxlength="500"
          class="input"
          [value]="form().address"
          (input)="set('address', $event)"
          placeholder="Город, улица, дом"
        />
        <app-field-error id="jk-address-error" [message]="message('address')" />
      </div>
      <div class="field">
        <label for="jk-cadastral" class="field-label">
          Кадастровый номер ЖК
        </label>
        <input
          id="jk-cadastral"
          [attr.aria-invalid]="!!message('cadastral_number')"
          aria-describedby="jk-cadastral-hint jk-cadastral-error"
          type="text"
          inputmode="numeric"
          maxlength="64"
          class="input"
          [value]="form().cadastral_number"
          (input)="set('cadastral_number', $event)"
          placeholder="21:319:021:848:8"
        />
        <p id="jk-cadastral-hint" class="field-hint">
          Необязательно. Номер земельного участка/здания без номера квартиры — по нему жители
          находят свой ЖК при регистрации.
        </p>
        <app-field-error id="jk-cadastral-error" [message]="message('cadastral_number')" />
      </div>
    </div>
  `,
})
export class JKFields {
  form = model.required<JKForm>();
  problem = input<FieldProblem | null>(null);

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }

  set(field: keyof JKForm, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.form.set({ ...this.form(), [field]: value });
  }
}
