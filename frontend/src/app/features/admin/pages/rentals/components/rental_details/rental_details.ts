import { Component, ElementRef, OnDestroy, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { FocusTrap } from '../../../../../../shared/directives/focus-trap';
import { AdminNav } from '../../../../layout/admin-nav';
import { TenantCard } from '../../../../components/tenant-card/tenant-card';
import { Rental } from '../../../../../../core/models/rental';
import { FieldError } from '../../../../../../shared/components/field-error/field-error';
import { focusInvalidField } from '../../../../../../shared/components/field-error/focus-invalid';
import { FieldProblem, fieldMessage } from '../../../../../../core/utils/field-problem';

@Component({
  selector: 'app-admin-rental-details',
  standalone: true,
  imports: [FieldError, DatePipe, FormsModule, TenantCard, FocusTrap],
  templateUrl: './rental_details.html',
})
export class AdminRentalDetails implements OnDestroy {
  /** `wide()`: the card stands beside the list; otherwise it is a modal drawer. */
  nav = inject(AdminNav);
  private title = viewChild.required<ElementRef<HTMLElement>>('title');
  private opener = document.activeElement as HTMLElement | null;

  rental = input.required<Rental>();

  closed = output<void>();
  cancelled = output<Rental>();
  forceReleased = output<Rental>();
  overdueReleased = output<{ rental: Rental; record: TerminationRecord }>();

  // Termination record form (agreement п. 5.2, ОСИ regulation п. 4.2–4.4)
  releaseFormOpen = signal(false);
  reason = signal('');
  note = signal('');
  police = signal(false);
  costs = signal(0);
  problem = signal<FieldProblem<'reason' | 'costs'> | null>(null);

  constructor() {
    focusInvalidField(this.problem);
    // Keyboard and screen-reader users land on the card they have just opened.
    afterNextRender(() => this.title().nativeElement.focus({ preventScroll: true }));
  }

  ngOnDestroy(): void {
    if (this.nav.wide() && this.opener?.isConnected) this.opener.focus({ preventScroll: true });
  }

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }

  close(): void {
    this.closed.emit();
  }

  /** An unfinished termination act is closed only by its own buttons. */
  onEscape(): void {
    const writing = this.releaseFormOpen() && this.rental().status === 'active';
    if (!writing) this.close();
  }

  statusLabel(status: Rental['status']): string {
    switch (status) {
      case 'active':
        return 'Активна';

      case 'locked':
        return 'Ожидает оплаты';

      case 'expired':
        return 'Истекла';

      case 'cancelled':
        return 'Отменена';

      default:
        return status;
    }
  }

  statusTag(status: Rental['status']): string {
    switch (status) {
      case 'active':
        return 'tag-ok';
      case 'locked':
        return 'tag-held';
      default:
        return 'tag-occupied';
    }
  }

  formatMoney(value: number): string {
    return new Intl.NumberFormat('ru-RU').format(value) + ' ₸';
  }

  remainingDays(): number {
    const rental = this.rental();

    if (rental.status !== 'active') {
      return 0;
    }

    const end = new Date(rental.ends_at).getTime();
    const now = Date.now();

    const diff = end - now;

    if (diff <= 0) {
      return 0;
    }

    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  cancelRental(): void {
    this.cancelled.emit(this.rental());
  }

  forceRelease(): void {
    this.forceReleased.emit(this.rental());
  }

  overdueDays() {
    const diff = Date.now() - new Date(this.rental().ends_at).getTime();

    return diff > 0 ? Math.floor(diff / 86400000) : 0;
  }

  isOverdue() {
    return this.rental().status === 'active' && this.overdueDays() > 0;
  }

  canReleaseOverdue() {
    return this.rental().status === 'active' && this.overdueDays() > 14;
  }

  releaseOverdue() {
    if (!this.reason().trim()) {
      this.problem.set({ field: 'reason', message: 'Укажите причину — арендатор увидит её' });
      return;
    }
    if (this.costs() < 0) {
      this.problem.set({ field: 'costs', message: 'Расходы не могут быть отрицательными' });
      return;
    }
    this.problem.set(null);
    this.overdueReleased.emit({
      rental: this.rental(),
      record: { reason: this.reason().trim(), note: this.note().trim(), police: this.police(), costs: Math.round(this.costs() || 0) },
    });
  }
}

export interface TerminationRecord {
  reason: string;
  note: string;
  police: boolean;
  costs: number;
}
