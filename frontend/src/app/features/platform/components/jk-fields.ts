import { Component, model } from '@angular/core';

import { JKForm } from '../../../core/models/platform';

/** Name, address and cadastral number of a ЖК (two-way bound, updated immutably). */
@Component({
  selector: 'app-jk-fields',
  standalone: true,
  template: `
    <div class="grid gap-4">
      <div class="field">
        <label for="jk-name" class="field-label">Название ЖК *</label>
        <input
          id="jk-name"
          type="text"
          maxlength="255"
          class="input"
          [value]="form().name"
          (input)="set('name', $event)"
          placeholder="ЖК «Пример»"
        />
      </div>
      <div class="field">
        <label for="jk-address" class="field-label">Адрес *</label>
        <input
          id="jk-address"
          type="text"
          maxlength="500"
          class="input"
          [value]="form().address"
          (input)="set('address', $event)"
          placeholder="Город, улица, дом"
        />
      </div>
      <div class="field">
        <label for="jk-cadastral" class="field-label">
          Кадастровый номер ЖК
        </label>
        <input
          id="jk-cadastral"
          type="text"
          inputmode="numeric"
          maxlength="64"
          class="input"
          [value]="form().cadastral_number"
          (input)="set('cadastral_number', $event)"
          placeholder="21:319:021:848:8"
        />
        <p class="field-hint">
          Необязательно. Номер земельного участка/здания без номера квартиры — по нему жители
          находят свой ЖК при регистрации.
        </p>
      </div>
    </div>
  `,
})
export class JKFields {
  form = model.required<JKForm>();

  set(field: keyof JKForm, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.form.set({ ...this.form(), [field]: value });
  }
}
