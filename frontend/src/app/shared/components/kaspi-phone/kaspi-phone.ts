import { Component, computed, input, model } from '@angular/core';

import { formatPhone, normalizePhone } from '../../../core/utils/phone';

/**
 * «Номер Kaspi» next to a pay button: prefilled with the profile phone, editable,
 * and says which number the invoice goes to. The parent validates with
 * `phoneProblem()` and sends `normalizePhone()` as `phone`.
 */
@Component({
  selector: 'app-kaspi-phone',
  standalone: true,
  template: `
    <div class="field">
      <label [for]="inputId()" class="field-label">Номер Kaspi</label>
      <input
        [id]="inputId()"
        type="tel"
        inputmode="tel"
        autocomplete="tel"
        placeholder="+7 777 000 00 00"
        [value]="phone()"
        (input)="phone.set($any($event.target).value)"
        [attr.aria-invalid]="!!error()"
        [attr.aria-describedby]="inputId() + '-hint'"
        class="input num"
      />
      <div [id]="inputId() + '-hint'">
        @if (error()) {
          <p role="alert" class="field-error">{{ error() }}</p>
        } @else if (target()) {
          <p class="field-hint">
            Счёт придёт в Kaspi на номер <b class="inline-block max-w-full text-brand-text">{{ target() }}</b>
          </p>
        } @else {
          <p class="field-hint">Номер, к которому привязан ваш Kaspi</p>
        }
      </div>
    </div>
  `,
})
export class KaspiPhone {
  phone = model('');
  error = input<string | null>(null);
  inputId = input('kaspi-phone');

  target = computed(() => (normalizePhone(this.phone()) ? formatPhone(this.phone()) : ''));
}
