import { Component, HostListener, inject } from '@angular/core';

import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { AdminConfirm } from './confirm';

@Component({
  selector: 'app-admin-confirm-dialog',
  standalone: true,
  imports: [FocusTrap],
  template: `
    @if (confirm.current(); as c) {
      <div class="dialog-dim">
        <div role="dialog" aria-modal="true" aria-labelledby="admin-confirm-title" aria-describedby="admin-confirm-text" class="dialog" appFocusTrap>
          <h2 id="admin-confirm-title" class="section-title">{{ c.title }}</h2>
          <p id="admin-confirm-text" class="text-brand-muted">{{ c.message }}</p>
          <div class="mt-2 grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              (click)="confirm.answer(true)"
              class="btn"
              [class]="c.danger ? 'btn-danger-solid' : 'btn-primary'"
            >
              {{ c.confirmLabel }}
            </button>
            <button type="button" data-autofocus (click)="confirm.answer(false)" class="btn btn-outline">Отмена</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class AdminConfirmDialog {
  confirm = inject(AdminConfirm);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.current()) this.confirm.answer(false);
  }
}
