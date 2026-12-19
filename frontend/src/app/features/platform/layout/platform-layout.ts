import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';
import { Logo } from '../../../shared/components/logo/logo';
import { ForcePasswordChange } from '../../../shared/components/change-password/force-password-change';

/** Shell of the super-admin panel: a top bar with the operator's name and logout. */
@Component({
  selector: 'app-platform-layout',
  standalone: true,
  imports: [RouterOutlet, Logo, ForcePasswordChange],
  template: `
    <header class="on-paint bg-paint-deep text-on-paint">
      <div
        class="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 pb-2 pl-[calc(16px+var(--sal))] pr-[calc(16px+var(--sar))] pt-[calc(8px+var(--sat))] lg:px-8"
      >
        <div class="flex min-w-0 flex-wrap items-center gap-x-5">
          <app-logo link="/platform" [onPaint]="true" />
          <p class="min-w-0 text-xs">Платформа · {{ user()?.full_name || 'Оператор платформы' }}</p>
        </div>
        <button type="button" (click)="logout()" [disabled]="leaving()" class="btn btn-sm btn-ghost-paint shrink-0">
          <i class="fas fa-right-from-bracket" aria-hidden="true"></i>
          Выйти
        </button>
      </div>
    </header>

    <main
      class="mx-auto w-full max-w-[1240px] pb-[calc(40px+var(--sab))] pl-[calc(16px+var(--sal))] pr-[calc(16px+var(--sar))] pt-6 lg:px-8"
    >
      <!-- The server refuses page data until a temporary password is replaced. -->
      @if (!passwordPending()) {
        <router-outlet />
      }
    </main>

    <app-force-password-change />
  `,
})
export class PlatformLayout {
  private auth = inject(AuthService);
  private router = inject(Router);

  user = this.auth.currentUser;
  leaving = signal(false);
  passwordPending = computed(() => !!this.auth.currentUser()?.must_change_password);

  logout(): void {
    this.leaving.set(true);
    this.auth.logout().subscribe(() => this.router.navigate(['/login']));
  }
}
