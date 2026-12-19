import { Component, computed, inject } from '@angular/core';

import { AuthService } from '../../../core/auth/auth.service';
import { FocusTrap } from '../../directives/focus-trap';
import { ChangePassword } from './change-password';

/** After the ОСИ reset a password, the user must choose their own before continuing. */
@Component({
  selector: 'app-force-password-change',
  standalone: true,
  imports: [ChangePassword, FocusTrap],
  template: `
    @if (required()) {
      <div class="dialog-dim z-[80]">
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="force-password-title" appFocusTrap>
          <h2 id="force-password-title" class="section-title">Придумайте новый пароль</h2>
          <p class="text-brand-muted">Вы вошли с временным паролем. Задайте свой пароль, чтобы продолжить.</p>
          <app-change-password currentLabel="Временный пароль" (done)="refresh()" />
        </div>
      </div>
    }
  `,
})
export class ForcePasswordChange {
  private auth = inject(AuthService);
  required = computed(() => !!this.auth.currentUser()?.must_change_password);

  refresh(): void {
    this.auth.getMe().subscribe();
  }
}
