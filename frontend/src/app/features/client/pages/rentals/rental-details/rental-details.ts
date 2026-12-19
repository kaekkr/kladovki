import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { switchMap } from 'rxjs';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { Rental, RentalStatus } from '../../../../../core/models/rental';
import { RentalService } from '../../../../../core/services/rental';
import { StorageService } from '../../../../../core/services/storage';
import { RequestService } from '../../../../../core/services/request';
import { SettingsService } from '../../../../../core/services/settings';
import { LegalService } from '../../../../../core/services/legal';
import { PaymentService } from '../../../../../core/services/payment';
import { ConsentCheckbox } from '../../../../../shared/components/consent-checkbox/consent-checkbox';
import { KaspiPhone } from '../../../../../shared/components/kaspi-phone/kaspi-phone';
import { FocusTrap } from '../../../../../shared/directives/focus-trap';
import { LoadError } from '../../../../../shared/components/load-error/load-error';
import { AuthService } from '../../../../../core/auth/auth.service';
import { formatPhone, normalizePhone, phoneProblem } from '../../../../../core/utils/phone';
import { formatRuDate, formatTenge } from '../../../../../core/utils/date-format';
import {
  pendingTariffRefund,
  rentalDebt,
  rentalPeriodLabel,
} from '../../../../../core/utils/rental-money';
import { canBook } from '../../../../../core/utils/resident-display';
import { TariffChoice } from './tariff-choice';
import { TransferSuccessor } from './transfer-successor';
import { TenantRequest } from '../../../../../core/models/request';
import { requestStatusLabel, requestTitle } from '../../../../../core/utils/request-display';
import {
  canRenew,
  isUnpaidExpired,
  overdueAdvice,
  RENEW_OPTIONS,
  renewalEndsAt,
  renewalPrice,
  rentalDisplayEndsAt,
  rentalStatusLabel,
  rentalTotalCost,
} from '../../../../../core/utils/rental-display';
import { Money } from '../../../../../shared/components/money/money';

@Component({
  selector: 'app-client-rental-details',
  standalone: true,
  imports: [Money, RouterLink, FocusTrap, ConsentCheckbox, KaspiPhone, LoadError, TariffChoice, TransferSuccessor],
  templateUrl: './rental-details.html',
})
export class ClientRentalDetails implements OnDestroy {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private rentalService = inject(RentalService);
  private storageService = inject(StorageService);
  private requestService = inject(RequestService);
  private settingsService = inject(SettingsService);
  private paymentService = inject(PaymentService);

  // Ticking "I accept the agreement" next to the pay button is the rental contract.
  /** Asked for at submit (cached), so a slow connection can't send an empty version. */
  private termsVersion = inject(LegalService).version('resident_terms');
  payConsent = signal(false);
  renewConsent = signal(false);

  /** Kaspi number for the invoice (booking and renewal): the profile phone, editable. */
  kaspiPhone = signal(formatPhone(this.auth.currentUser()?.phone ?? ''));
  kaspiError = signal<string | null>(null);

  // Renewal (продление): pay for more months on an active rental.
  canRenew = canRenew;
  /** Blocked residents and former owners can't pay a further period (the server refuses too). */
  mayPay = computed(() => canBook(this.auth.currentUser()));
  renewOptions = RENEW_OPTIONS;
  renewMonths = signal(1);
  renewing = signal(false);
  renewError = signal<string | null>(null);
  renewMessage = signal<string | null>(null);
  /** The payment panel is hidden until the tenant ticks «Оплатить следующий период»; it closes after a payment. */
  renewOpen = signal(false);
  private storageArea = signal<number | null>(null);
  private tariff = signal<number | null>(null);
  private renewPoll: ReturnType<typeof setInterval> | null = null;

  renewEnds = computed(() => {
    const r = this.rental();
    return r ? renewalEndsAt(r, this.renewMonths()) : '';
  });
  renewPriceValue = computed(() => {
    const area = this.storageArea();
    const tariff = this.tariff();
    return area === null || tariff === null ? null : renewalPrice(area, tariff, this.renewMonths());
  });

  /**
   * ≈ debt that stays after the chosen renewal; 0 when it covers the overdue time.
   * The server moves the rental to the current tariff on payment, so the rest is counted at that price.
   */
  debtAfterRenewal = computed(() => {
    const r = this.rental();
    if (!r) return 0;
    const area = this.storageArea();
    const tariff = this.tariff();
    const price = area === null || tariff === null ? r.price_per_month : renewalPrice(area, tariff, 1);
    return rentalDebt({ status: r.status, ends_at: this.renewEnds(), price_per_month: price });
  });
  overdueAdvice = computed(() => {
    const r = this.rental();
    return r ? overdueAdvice(r, this.mayPay()) : '';
  });

  requests = signal<TenantRequest[]>([]);
  requestTitle = requestTitle;
  requestStatusLabel = requestStatusLabel;
  choosing = signal(false);
  requestError = signal<string | null>(null);
  terminateOpen = signal(false);
  terminateComment = signal('');

  pendingChoice = computed(() => this.requests().find((r) => r.status === 'awaiting_choice') ?? null);
  /** The choice stays open after the paid term ends, but not once the rental itself is closed. */
  choiceShown = computed(() => this.rental()?.status === 'active' && !!this.pendingChoice());
  openTermination = computed(
    () =>
      this.requests().find((r) => r.type === 'early_termination' && r.status === 'open') ?? null,
  );

  loading = signal(true);
  error = signal(false);
  /** 404 → «Аренда не найдена»; anything else → «Повторить». */
  notFound = signal(false);
  rental = signal<Rental | null>(null);

  /** Refund the ОСИ still owes (server field; older servers: from the open request). */
  refundDue = computed(() => {
    const r = this.rental();
    if (!r) return 0;
    return r.refund_pending ?? pendingTariffRefund(r.id, this.requests());
  });
  /** The server keeps total_paid whole until the ОСИ confirms the refund. */
  paidTotal = computed(() => this.rental()?.total_paid ?? 0);
  periodLabel = computed(() => {
    const r = this.rental();
    return r ? rentalPeriodLabel(r.starts_at, this.displayEndsAt(r)) : '—';
  });
  /** How much of the paid period has passed, for the bar under the number plate. */
  periodUsed = computed(() => {
    const r = this.rental();
    if (!r) return 0;
    const start = new Date(r.starts_at).getTime();
    const end = new Date(r.ends_at).getTime();
    return end > start ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : 0;
  });
  debt = computed(() => {
    const r = this.rental();
    return r ? rentalDebt(r) : 0;
  });

  paying = signal(false); // Теперь это состояние "Ожидание оплаты в Kaspi"
  paymentError = signal<string | null>(null);

  remainingSeconds = signal(0);

  private timer: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.load();
  }

  isUnpaidExpired = isUnpaidExpired;
  totalCost = rentalTotalCost;
  displayEndsAt = rentalDisplayEndsAt;
  displayStatusLabel = rentalStatusLabel;

  statusClass(status: RentalStatus): string {
    switch (status) {
      case 'active':
        return 'tag-ok';
      case 'locked':
        return 'tag-held';
      case 'expired':
      case 'cancelled':
        return 'tag-occupied';
      default:
        return 'tag-occupied';
    }
  }

  formatMoney = formatTenge;
  formatDate = formatRuDate;

  formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;

    return `${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
  }

  /** Canonical Kaspi number, or null with the problem shown under the field. */
  private validKaspiPhone(): string | null {
    const problem = phoneProblem(this.kaspiPhone());
    this.kaspiError.set(problem);
    return problem ? null : normalizePhone(this.kaspiPhone());
  }

  canPay(): boolean {
    return this.rental()?.status === 'locked' && this.remainingSeconds() > 0 && !this.paying();
  }

  pay(): void {
    const currentRental = this.rental();

    if (!currentRental || !this.canPay()) {
      return;
    }
    const phone = this.validKaspiPhone();
    if (!phone) return;

    this.paying.set(true);
    this.paymentError.set(null);

    this.termsVersion
      .pipe(
        switchMap((version) =>
          this.rentalService.createPayment({
            rental_id: currentRental.id,
            phone,
            accepted_terms_version: version,
          }),
        ),
      )
      .subscribe({
        next: () => {
          // Счет успешно отправлен в Kaspi, запускаем опрос (поллинг) статуса
          this.startPolling(currentRental.id);
        },
        error: (error) => {
          this.paying.set(false);

          if (error.status === 409) {
            // Either the hold expired or an invoice is already waiting in Kaspi.
            this.paymentError.set(
              error.error?.error || 'Срок бронирования истёк. Кладовка больше не удерживается за вами.',
            );
            this.load();
            return;
          }

          this.paymentError.set(
            error.error?.error || 'Не удалось отправить счёт в Kaspi. Попробуйте ещё раз.',
          );
        },
      });
  }

  // Запуск поллинга для ожидания оплаты
  private startPolling(rentalId: string): void {
    this.stopPolling();

    this.pollTimer = setInterval(() => {
      this.rentalService.getById(rentalId).subscribe({
        next: (rental) => {
          if (rental.status === 'active') {
            // Оплата прошла успешно!
            this.stopPolling();
            this.paying.set(false);
            this.rental.set(rental);
            this.loadRequests(rentalId); // the tariff may have dropped since the invoice
          } else if (rental.status === 'cancelled' || rental.status === 'expired') {
            // Если бронь отменилась или истекла
            this.stopPolling();
            this.paying.set(false);
            this.rental.set(rental);
            this.paymentError.set('Время оплаты истекло, бронь отменена.');
          }
        },
        error: () => {
          // Игнорируем сетевые ошибки во время поллинга, пробуем снова
        },
      });
      // The invoice may be declined or cancelled in Kaspi while the hold is still
      // valid — then stop waiting and let the resident send a new one.
      this.paymentService.listMine().subscribe({
        next: (payments) => {
          const latest = payments.find((p) => p.rental_id === rentalId);
          if (latest?.status === 'failed' && this.paying()) {
            this.stopPolling();
            this.paying.set(false);
            this.paymentError.set('Счёт отклонён или отменён в Kaspi. Можно отправить новый, пока действует бронь.');
          }
        },
      });
    }, 3000); // Проверяем каждые 3 секунды
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private startTimer(endsAt: string): void {
    this.stopTimer();

    const update = () => {
      const end = new Date(endsAt).getTime();
      const now = Date.now();

      const seconds = Math.max(0, Math.ceil((end - now) / 1000));

      this.remainingSeconds.set(seconds);

      if (seconds <= 0) {
        this.stopTimer();

        if (this.rental()?.status === 'locked') {
          this.load();
        }
      }
    };

    update();

    this.timer = setInterval(update, 1000);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  load(): void {
    const rentalId = this.route.snapshot.paramMap.get('id');

    if (!rentalId) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }

    this.loading.set(true);
    this.error.set(false);
    this.notFound.set(false);
    this.paymentError.set(null);

    this.rentalService.getById(rentalId).subscribe({
      next: (rental) => {
        this.rental.set(rental);
        this.loading.set(false);
        this.loadRequests(rental.id);
        if (canRenew(rental)) this.loadRenewalPrice(rental);

        if (rental.status === 'locked') {
          this.startTimer(rental.ends_at);
        } else {
          this.stopTimer();
          this.remainingSeconds.set(0);
        }
      },
      error: (err) => {
        this.rental.set(null);
        this.loading.set(false);
        this.error.set(true);
        this.notFound.set(err?.status === 404 || err?.status === 403);
        this.stopTimer();
      },
    });
  }

  private loadRequests(rentalId: string): void {
    this.requestService.listMine().subscribe({
      next: (list) => this.requests.set(list.filter((r) => r.rental_id === rentalId)),
      error: () => this.requests.set([]),
    });
  }

  choose(choice: 'extend' | 'refund'): void {
    const req = this.pendingChoice();
    const rental = this.rental();
    if (!req || !rental) return;
    this.choosing.set(true);
    this.requestError.set(null);
    this.requestService.choose(req.id, choice).subscribe({
      next: () => {
        this.choosing.set(false);
        this.load();
      },
      error: (err) => {
        this.choosing.set(false);
        this.requestError.set(err?.error?.error || 'Не удалось сохранить выбор');
      },
    });
  }

  canTerminate(): boolean {
    const r = this.rental();
    return !!r && r.status === 'active' && !this.isOverdue(r.ends_at) && !this.openTermination();
  }

  /** The termination form shows its own error; otherwise it goes next to the tariff choice. */
  terminateFormShown(): boolean {
    return this.canTerminate() && this.terminateOpen();
  }

  terminate(): void {
    const rental = this.rental();
    if (!rental) return;
    this.choosing.set(true);
    this.requestError.set(null);
    this.requestService.terminateRental(rental.id, this.terminateComment().trim()).subscribe({
      next: () => {
        this.choosing.set(false);
        this.terminateOpen.set(false);
        this.loadRequests(rental.id);
      },
      error: (err) => {
        this.choosing.set(false);
        this.requestError.set(err?.error?.error || 'Не удалось отправить заявку');
      },
    });
  }

  private loadRenewalPrice(rental: Rental): void {
    this.storageService.getById(rental.storage_id).subscribe({
      next: (st) => this.storageArea.set(st.area),
      error: () => this.storageArea.set(null),
    });
    this.settingsService.getTariff(rental.jk_id).subscribe({
      next: (t) => this.tariff.set(t.amount > 0 ? t.amount : null),
      error: () => this.tariff.set(null),
    });
  }

  toggleRenew(open: boolean): void {
    if (this.renewing()) return;
    this.renewOpen.set(open);
    this.renewError.set(null);
    if (open) {
      this.renewMessage.set(null);
      this.renewConsent.set(false);
    }
  }

  renew(): void {
    const rental = this.rental();
    if (!rental || this.renewing()) return;
    const phone = this.validKaspiPhone();
    if (!phone) return;
    const previousEnd = rental.ends_at;
    this.renewing.set(true);
    this.renewError.set(null);
    this.renewMessage.set(null);

    const months = this.renewMonths();
    this.termsVersion.pipe(
      switchMap((version) => this.rentalService.renew(rental.id, months, version, phone)),
    ).subscribe({
      next: () => this.pollRenewal(rental.id, previousEnd),
      error: (err) => {
        this.renewing.set(false);
        this.renewError.set(err?.error?.error || 'Не удалось отправить счёт в Kaspi. Попробуйте ещё раз.');
      },
    });
  }

  /** Waits (up to 15 min) until the webhook moves ends_at forward. */
  private pollRenewal(rentalId: string, previousEnd: string): void {
    this.stopRenewPoll();
    const deadline = Date.now() + 15 * 60_000;
    const giveUpWhenLate = () => {
      if (Date.now() <= deadline) return;
      this.stopRenewPoll();
      this.renewing.set(false);
      this.renewError.set('Оплата пока не поступила. Если вы оплатили — обновите страницу позже.');
    };
    const check = () => {
      this.rentalService.getById(rentalId).subscribe({
        next: (r) => {
          if (r.ends_at !== previousEnd) {
            this.stopRenewPoll();
            this.renewing.set(false);
            this.rental.set(r);
            this.renewOpen.set(false);
            this.renewConsent.set(false);
            this.renewMonths.set(1);
            this.loadRequests(rentalId); // the offered extension counts from the new end
            this.renewMessage.set(
              this.isOverdue(r.ends_at)
                ? `Оплачено до ${this.formatDate(r.ends_at)}. Долг закрыт частично: осталось ≈ ${this.formatMoney(this.debt())}.`
                : `Аренда продлена до ${this.formatDate(r.ends_at)}.`,
            );
          } else {
            giveUpWhenLate();
          }
        },
        error: giveUpWhenLate, // a lost connection: the next check tries again
      });
    };
    check();
    this.renewPoll = setInterval(check, 3000);
  }

  private stopRenewPoll(): void {
    if (this.renewPoll) {
      clearInterval(this.renewPoll);
      this.renewPoll = null;
    }
  }

  cancelPaymentLoading(): void {
    this.stopPolling();
    this.paying.set(false);
  }

  isOverdue(endsAt: string): boolean {
    return new Date(endsAt).getTime() < Date.now();
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.stopPolling();
    this.stopRenewPoll();
  }
}
