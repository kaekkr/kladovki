import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { OwnerType } from '../../../../core/auth/auth.models';
import { ResidentService } from '../../../../core/services/resident';
import { ownerProblem } from '../../../../core/utils/resident-display';

/**
 * Banner for residents who may not book: blocked by the ОСИ, or accounts from
 * before the egov check (pending / rejected) — those re-check ownership via egov.
 */
@Component({
  selector: 'app-account-status',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet],
  templateUrl: './account-status.html',
})
export class AccountStatus {
  private auth = inject(AuthService);
  private residents = inject(ResidentService);

  user = this.auth.currentUser;
  status = computed(() => {
    const u = this.user();
    return u?.role === 'resident' ? (u.status ?? 'active') : 'active';
  });

  ownershipLost = computed(() => this.status() === 'active' && !!this.user()?.ownership_lost);

  ownerType = signal<OwnerType>(this.user()?.owner_type ?? 'person');
  companyBin = signal(this.user()?.company_bin ?? '');
  companyName = signal(this.user()?.company_name ?? '');
  saving = signal(false);
  error = signal<string | null>(null);

  recheck(): void {
    const company = this.ownerType() === 'company';
    const owner = {
      owner_type: this.ownerType(),
      company_bin: company ? this.companyBin().trim() : '',
      company_name: company ? this.companyName().trim() : '',
    };
    const problem = ownerProblem(owner);
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.residents.recheckOwnership(owner).subscribe({
      next: () => {
        this.saving.set(false);
        this.auth.getMe().subscribe();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(
          err?.error?.error || 'Не удалось проверить собственность. Попробуйте позже.',
        );
      },
    });
  }
}
