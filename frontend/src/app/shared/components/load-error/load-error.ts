import { Component, input, output } from '@angular/core';

/**
 * «Не удалось загрузить …» with a «Повторить» button. Every page that loads
 * data uses it, so a timeout or a sleeping server never leaves a dead screen.
 */
@Component({
  selector: 'app-load-error',
  standalone: true,
  template: `
    <div role="alert" class="note note-danger flex flex-wrap items-center justify-between gap-3">
      <span class="font-bold">{{ message() }}</span>
      <button type="button" (click)="retry.emit()" class="btn btn-sm btn-outline">Повторить</button>
    </div>
  `,
})
export class LoadError {
  message = input('Не удалось загрузить данные.');
  retry = output<void>();
}
