import { Component, ElementRef, afterNextRender, inject, input, output } from '@angular/core';

import { FocusTrap } from '../../directives/focus-trap';

/**
 * In-app confirmation (instead of window.confirm, which looks broken in the
 * Android app). The body is projected: `<app-confirm-dialog …>text</app-confirm-dialog>`.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [FocusTrap],
  host: { '(document:keydown.escape)': 'cancelled.emit()' },
  template: `
    <div class="dialog-dim">
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-text" class="dialog" appFocusTrap>
        <h2 id="confirm-dialog-title" class="section-title">{{ title() }}</h2>
        <div id="confirm-dialog-text" class="text-brand-muted"><ng-content /></div>
        <div class="mt-2 grid gap-2.5 sm:grid-cols-2">
          <button type="button" [disabled]="busy()" (click)="confirmed.emit()" class="btn btn-primary">
            {{ busy() ? 'Сохранение…' : confirmLabel() }}
          </button>
          <button type="button" data-autofocus (click)="cancelled.emit()" class="btn btn-outline">
            {{ cancelLabel() }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmDialog {
  title = input.required<string>();
  confirmLabel = input('Подтвердить');
  cancelLabel = input('Отмена');
  busy = input(false);
  confirmed = output<void>();
  cancelled = output<void>();

  constructor() {
    const host = inject(ElementRef<HTMLElement>);
    // Focus the safe option, so an accidental «Enter» does not confirm.
    afterNextRender(() => host.nativeElement.querySelector('[data-autofocus]')?.focus());
  }
}
