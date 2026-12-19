import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';

import { AuthService } from '../../../../core/auth/auth.service';
import { TenantRequest } from '../../../../core/models/request';
import { RequestService } from '../../../../core/services/request';
import { LoadError } from '../../../../shared/components/load-error/load-error';
import { CallButton } from '../../../../shared/components/call-button/call-button';
import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { TariffCalculation } from './tariff-calculation';
import { AdminBadges } from '../../layout/admin-badges';
import {
  isTenantQuery,
  needsOsiAction,
  requestStatusLabel,
  requestTitle,
} from '../../../../core/utils/request-display';
import { ResultCount } from '../../../../shared/components/result-count/result-count';
import { Money } from '../../../../shared/components/money/money';

type Filter = 'open' | 'closed' | 'all';

/** OSI request monitor: early terminations, refunds after tariff decrease, late payments. */
@Component({
  selector: 'app-admin-requests',
  standalone: true,
  imports: [Money, ResultCount, CallButton, DatePipe, FocusTrap, LoadError, TariffCalculation],
  templateUrl: './requests.html',
})
export class AdminRequests {
  private auth = inject(AuthService);
  private requestService = inject(RequestService);
  private badges = inject(AdminBadges);

  requests = signal<TenantRequest[]>([]);
  loading = signal(true);
  error = signal(false);
  filter = signal<Filter>('open');

  // Resolve dialog
  active = signal<TenantRequest | null>(null);
  action = signal<'approve' | 'reject'>('approve');
  comment = signal('');
  saving = signal(false);
  actionError = signal<string | null>(null);

  title = requestTitle;
  statusLabel = requestStatusLabel;
  needsAction = needsOsiAction;

  /** Questions to tenants after a tariff decrease that are not answered yet. */
  queries = computed(() => this.requests().filter(isTenantQuery));

  /** The tenants' заявки: answered queries, early terminations, payment refunds. */
  private claims = computed(() => this.requests().filter((r) => !isTenantQuery(r)));

  counts = computed(() => ({
    open: this.claims().filter((r) => r.status === 'open').length,
  }));

  visible = computed(() => {
    const f = this.filter();
    return this.claims().filter((r) => {
      if (f === 'all') return true;
      if (f === 'closed') return r.status === 'done' || r.status === 'rejected';
      return r.status === f;
    });
  });

  constructor() {
    this.load();
  }

  load(): void {
    const jkId = this.auth.currentUser()?.jk_id;
    if (!jkId) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    this.loading.set(true);
    this.requestService.listByJK(jkId).subscribe({
      next: (list) => {
        this.requests.set(list);
        this.loading.set(false);
        this.error.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  open(r: TenantRequest, action: 'approve' | 'reject'): void {
    this.active.set(r);
    this.action.set(action);
    this.comment.set('');
    this.actionError.set(null);
  }

  approveLabel(r: TenantRequest): string {
    return r.type === 'early_termination' ? 'Одобрить и освободить кладовку' : 'Деньги возвращены';
  }

  submit(): void {
    const r = this.active();
    if (!r) return;
    this.saving.set(true);
    this.requestService.resolve(r.id, this.action(), this.comment().trim()).subscribe({
      next: () => {
        this.saving.set(false);
        this.active.set(null);
        this.load();
        this.badges.refresh();
      },
      error: (err) => {
        this.saving.set(false);
        this.actionError.set(err?.error?.error || 'Не удалось обработать заявку');
      },
    });
  }

  formatMoney(value: number): string {
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value) + '\u00a0₸';
  }

  statusClass(r: TenantRequest): string {
    switch (r.status) {
      case 'open':
        return 'tag-held';
      case 'awaiting_choice':
        return 'tag-wait';
      case 'done':
        return 'tag-ok';
      default:
        return 'tag-occupied';
    }
  }

  statusIcon(r: TenantRequest): string {
    if (r.status === 'done') return 'fa-check';
    return r.status === 'rejected' ? 'fa-xmark' : 'fa-clock';
  }
}
