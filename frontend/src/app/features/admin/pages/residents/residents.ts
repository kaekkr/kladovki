import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';
import { User, UserStatus } from '../../../../core/auth/auth.models';
import { EgovTest, ResidentService, ReviewAction } from '../../../../core/services/resident';
import { propertyLabel, residentStatusLabel } from '../../../../core/utils/resident-display';
import { matchesSearch } from '../../../../core/utils/admin-search';
import { CallButton } from '../../../../shared/components/call-button/call-button';
import { LoadError } from '../../../../shared/components/load-error/load-error';
import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { AdminConfirm } from '../../components/confirm-dialog/confirm';
import { EgovTestSwitch } from './egov-test-switch';
import { AdminBadges } from '../../layout/admin-badges';
import { BackdropClose } from '../../../../shared/directives/backdrop-close';
import { ResultCount } from '../../../../shared/components/result-count/result-count';

type Filter = UserStatus | 'all';

/** Residents of the ЖК. egov confirms ownership at registration; the ОСИ may block / unblock. */
@Component({
  selector: 'app-admin-residents',
  standalone: true,
  imports: [ResultCount, BackdropClose, CallButton, DatePipe, EgovTestSwitch, FocusTrap, FormsModule, LoadError],
  templateUrl: './residents.html',
})
export class AdminResidents {
  private auth = inject(AuthService);
  private residents = inject(ResidentService);
  private confirm = inject(AdminConfirm);
  private badges = inject(AdminBadges);

  list = signal<User[]>([]);
  loading = signal(true);
  error = signal(false);
  filter = signal<Filter>('all');
  search = signal('');

  /** Set only on test deployments (the egov stub). */
  egovTest = signal<EgovTest | null>(null);

  // Block dialog (optional reason)
  active = signal<User | null>(null);
  comment = signal('');
  saving = signal(false);
  actionError = signal<string | null>(null);

  statusLabel = residentStatusLabel;

  // Password reset: the temporary password is shown once to the ОСИ.
  resetFor = signal<User | null>(null);
  tempPassword = signal<string | null>(null);
  resetError = signal<string | null>(null);
  copied = signal(false);

  async resetPassword(u: User): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Сбросить пароль',
      message: `Житель ${u.full_name} получит временный пароль, старый перестанет работать. При входе он должен будет придумать новый.`,
      confirmLabel: 'Сбросить пароль',
    });
    if (!ok) return;
    this.resetFor.set(u);
    this.tempPassword.set(null);
    this.resetError.set(null);
    this.copied.set(false);
    this.residents.resetPassword(u.id).subscribe({
      next: (r) => this.tempPassword.set(r.temporary_password),
      error: (err) => this.resetError.set(err?.error?.error || 'Не удалось сбросить пароль'),
    });
  }

  copyTemp(): void {
    const p = this.tempPassword();
    if (!p) return;
    navigator.clipboard?.writeText(p);
    this.copied.set(true);
  }
  filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'Все' },
    { key: 'active', label: 'Собственники' },
    { key: 'blocked', label: 'Заблокированы' },
  ];

  visible = computed(() => {
    const f = this.filter();
    const q = this.search();
    return this.list().filter(
      (u) =>
        (f === 'all' || u.status === f) &&
        matchesSearch([u.full_name, u.phone, u.iin, u.premises_number, u.premises_cadastral, u.company_name], q),
    );
  });

  constructor() {
    this.load();
    this.loadEgovTest();
  }

  loadEgovTest(): void {
    this.residents.egovTest().subscribe({
      next: (state) => this.egovTest.set(state.available ? state : null),
      error: () => this.egovTest.set(null), // only a testing aid: the page works without it
    });
  }

  load(): void {
    const jkId = this.auth.currentUser()?.jk_id;
    if (!jkId) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    this.loading.set(true);
    this.residents.listByJK(jkId).subscribe({
      next: (list) => {
        this.list.set(list);
        this.loading.set(false);
        this.error.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  property(u: User): string {
    return propertyLabel({
      owner_type: u.owner_type ?? 'person',
      premises_kind: u.premises_kind ?? 'flat',
      premises_number: u.premises_number || '—',
      company_bin: u.company_bin,
      company_name: u.company_name,
    });
  }

  unblock(u: User): void {
    this.send(u, 'approve', '');
  }

  open(u: User): void {
    this.active.set(u);
    this.comment.set('');
    this.actionError.set(null);
  }

  submit(): void {
    const u = this.active();
    if (!u) return;
    this.send(u, 'block', this.comment().trim());
  }

  private send(u: User, action: ReviewAction, comment: string): void {
    this.saving.set(true);
    this.actionError.set(null);
    this.residents.review(u.id, action, comment).subscribe({
      next: () => {
        this.saving.set(false);
        this.active.set(null);
        this.load();
        this.badges.refresh();
      },
      error: (err) => {
        this.saving.set(false);
        this.actionError.set(err?.error?.error || 'Не удалось сохранить решение');
      },
    });
  }

  statusClass(status: UserStatus | undefined): string {
    switch (status) {
      case 'pending':
        return 'tag-wait';
      case 'active':
        return 'tag-free';
      case 'rejected':
      case 'blocked':
        return 'tag-danger';
      default:
        return 'tag-occupied';
    }
  }
}
