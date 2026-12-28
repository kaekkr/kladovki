import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../../core/auth/auth.service';
import { Payment, PaymentStatus } from '../../../../core/models/payment';
import { PaymentService } from '../../../../core/services/payment';
import { downloadFile, inPeriod, toCsv } from '../../../../core/utils/csv';
import {
  formatRuDate,
  formatRuTime,
  paymentProviderLabel,
} from '../../../../core/utils/date-format';
import { LoadError } from '../../../../shared/components/load-error/load-error';
import { Money } from '../../../../shared/components/money/money';

@Component({
  selector: 'app-client-payments',
  standalone: true,
  imports: [Money, RouterLink, LoadError],
  templateUrl: './payments.html',
})
export class ClientPayments {
  private auth = inject(AuthService);
  private paymentService = inject(PaymentService);

  loading = signal(true);
  error = signal(false);
  downloading = signal(false);
  downloadError = signal(false);

  private all = signal<Payment[]>([]);
  /** Report period (agreement п. 7.1); empty = all time. */
  from = signal('');
  to = signal('');
  payments = computed(() => this.all().filter((p) => inPeriod(p.created_at, this.from(), this.to())));

  /** Own payments for the selected period as an Excel file. */
  async downloadReport(): Promise<void> {
    const rows = this.payments().map((p) => [
      new Date(p.created_at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty' }),
      '№' + p.storage_number,
      this.statusLabel(p.status),
      p.amount,
    ]);
    this.downloading.set(true);
    this.downloadError.set(false);
    try {
      await downloadFile(toCsv(['Дата', 'Кладовка', 'Статус', 'Сумма, ₸'], rows), 'Мои платежи.csv');
    } catch {
      this.downloadError.set(true);
    } finally {
      this.downloading.set(false);
    }
  }

  totalPaid = computed(() =>
    this.payments()
      .filter((payment) => payment.status === 'success')
      .reduce((sum, payment) => sum + payment.amount, 0),
  );

  successfulCount = computed(
    () => this.payments().filter((payment) => payment.status === 'success').length,
  );

  pendingCount = computed(
    () => this.payments().filter((payment) => payment.status === 'pending').length,
  );

  constructor() {
    this.load();
  }

  statusLabel(status: PaymentStatus): string {
    switch (status) {
      case 'success':
        return 'Оплачено';

      case 'pending':
        return 'В обработке';

      case 'failed':
        return 'Не оплачено';

      default:
        return status;
    }
  }

  statusClass(status: PaymentStatus): string {
    switch (status) {
      case 'success':
        return 'tag-ok';

      case 'pending':
        return 'tag-held';

      case 'failed':
        return 'tag-danger';

      default:
        return 'tag-occupied';
    }
  }

  statusIcon(status: PaymentStatus): string {
    switch (status) {
      case 'success':
        return 'fa-check';

      case 'pending':
        return 'fa-clock';

      case 'failed':
        return 'fa-xmark';

      default:
        return 'fa-credit-card';
    }
  }

  providerLabel = paymentProviderLabel;
  formatDate = formatRuDate;
  formatTime = formatRuTime;

  trackByPayment(_: number, payment: Payment): string {
    return payment.id;
  }

  load(): void {
    const user = this.auth.currentUser();
    const jkId = user?.jk_id;
    const userId = user?.id;

    if (!jkId || !userId) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }

    this.loading.set(true);
    this.error.set(false);

    this.paymentService.listMine().subscribe({
      next: (allPayments) => {
        const myPayments = allPayments
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        this.all.set(myPayments);
        this.loading.set(false);
      },

      error: () => {
        this.all.set([]);
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }
}
