import { Component, input, output, signal } from '@angular/core';

/** Shows a generated temporary password once, with a copy button and a warning. */
@Component({
  selector: 'app-temp-password',
  standalone: true,
  template: `
    <div class="note note-warn grid gap-3" role="alert">
      <p class="font-bold">{{ title() }}</p>
      @if (login()) {
        <p>Логин: <b class="break-all">{{ login() }}</b></p>
      }
      <div class="flex flex-col gap-2.5 sm:flex-row">
        <input
          type="text"
          readonly
          [value]="password()"
          aria-label="Временный пароль"
          class="input font-mono tracking-wider"
        />
        <button type="button" (click)="copy()" class="btn btn-primary shrink-0" aria-live="polite">
          {{ copied() ? 'Скопировано!' : copyFailed() ? 'Выделите и скопируйте' : 'Копировать' }}
        </button>
      </div>
      <p>
        Пароль показывается только один раз. Сохраните его и передайте лично. При первом входе система попросит придумать
        новый пароль.
      </p>
      <button type="button" (click)="closed.emit()" class="btn btn-outline justify-self-start">Я сохранил пароль</button>
    </div>
  `,
})
export class TempPassword {
  title = input('Временный пароль');
  login = input<string>('');
  password = input.required<string>();
  closed = output<void>();

  copied = signal(false);
  copyFailed = signal(false);

  copy(): void {
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      this.copyFailed.set(true);
      return;
    }
    clipboard.writeText(this.password()).then(
      () => this.copied.set(true),
      () => this.copyFailed.set(true),
    );
  }
}
