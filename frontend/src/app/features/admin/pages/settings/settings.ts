import { LoadError } from '../../../../shared/components/load-error/load-error';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChangePassword } from '../../../../shared/components/change-password/change-password';
import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { TariffHistory } from './tariff-history/tariff-history';
import { AuthService } from '../../../../core/auth/auth.service';
import { SettingsService } from '../../../../core/services/settings';
import { AdminSettings } from '../../../../core/models/settings';
import {
  apiErrorText,
  normalizeCadastral,
  jkFormProblem,
  serverProblem,
} from '../../../../core/utils/platform-form';
import { FieldError } from '../../../../shared/components/field-error/field-error';
import { focusInvalidField } from '../../../../shared/components/field-error/focus-invalid';
import { FieldProblem, fieldMessage, formMessage } from '../../../../core/utils/field-problem';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [FieldError, LoadError, FocusTrap, FormsModule, RouterLink, ChangePassword, TariffHistory],
  templateUrl: './settings.html',
})
export class AdminSettingsPage {
  Math = Math;

  private authService = inject(AuthService);
  private settingsService = inject(SettingsService);

  loading = signal(true);
  error = signal(false);
  saving = signal(false);
  saveMessage = signal('');
  /** Shown under the field it is about, or next to «Сохранить». */
  problem = signal<FieldProblem | null>(null);
  formMessage = formMessage;
  /** How many tenants were asked to choose extend/refund by the last save. */
  recalcSent = signal(0);

  // Form state
  jkId = signal('');
  jkName = signal('');
  jkAddress = signal('');
  /** egov premises numbers start with it — that is how owners are matched to this ЖК. */
  jkCadastral = signal('');
  tariffAmount = signal(0);
  initialTariffAmount = signal(0); // Для отслеживания уменьшения
  lockMinutes = signal(5);

  // Read-only account
  userName = signal('');
  userPhone = signal('');

  // Модальное окно перерасчета при уменьшении тарифа
  showRecalculateModal = signal(false);
  affectedRentalsCount = signal(0);
  totalDifferenceAmount = signal(0);

  constructor() {
    focusInvalidField(this.problem);
    this.load();
  }

  load(): void {
    const user = this.authService.currentUser();
    const jkId = user?.jk_id;
    if (!jkId) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }

    this.jkId.set(jkId);
    this.userName.set(user?.full_name ?? 'Админ');
    this.userPhone.set(user?.phone ?? '');

    this.loading.set(true);
    this.error.set(false);

    this.settingsService.load(jkId).subscribe({
      next: (s: AdminSettings) => {
        this.jkName.set(s.jk.name);
        this.jkAddress.set(s.jk.address ?? '');
        this.jkCadastral.set(s.jk.cadastral_number ?? '');
        this.tariffAmount.set(s.tariff.amount);
        this.initialTariffAmount.set(s.tariff.amount); // Сохраняем оригинал
        this.lockMinutes.set(s.rental.lock_duration_minutes);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }

  save(): void {
    const jkProblem = jkFormProblem({
      name: this.jkName(),
      address: this.jkAddress(),
      cadastral_number: this.jkCadastral(),
    });
    if (jkProblem) {
      this.saveMessage.set('');
      this.problem.set(jkProblem);
      return;
    }
    const newTariff = Number(this.tariffAmount()) || 0;
    const oldTariff = Number(this.initialTariffAmount()) || 0;

    // Если тариф уменьшился — запрашиваем превью с бэкенда
    if (newTariff < oldTariff) {
      const jkId = this.authService.currentUser()?.jk_id;
      if (!jkId) return;

      this.saving.set(true);
      this.settingsService.previewTariffReduction(jkId, newTariff).subscribe({
        next: (res) => {
          this.saving.set(false);
          if (res.affected_count === 0) {
            this.executeSave();
            return;
          }
          this.affectedRentalsCount.set(res.affected_count);
          this.totalDifferenceAmount.set(res.total_difference);
          this.showRecalculateModal.set(true);
        },
        error: () => {
          this.saving.set(false);
          this.problem.set({ field: null, message: 'Не удалось рассчитать перерасчет' });
        },
      });
      return;
    }

    // Если тариф вырос или не изменился — сохраняем напрямую
    this.executeSave();
  }

  confirmRecalculation(): void {
    this.showRecalculateModal.set(false);
    this.executeSave();
  }

  executeSave(): void {
    const jkId = this.authService.currentUser()?.jk_id;
    if (!jkId) return;

    this.saving.set(true);
    this.saveMessage.set('');
    this.problem.set(null);

    const jk = {
      name: this.jkName().trim(),
      address: this.jkAddress().trim(),
      cadastral_number: normalizeCadastral(this.jkCadastral()),
    };
    this.settingsService.saveJK(jkId, jk).subscribe({
      next: (saved) => {
        this.jkCadastral.set(saved.cadastral_number ?? jk.cadastral_number);
        this.saveTariffAndRental(jkId);
      },
      error: (err) => {
        this.saving.set(false);
        this.problem.set(serverProblem(apiErrorText(err, 'Не удалось сохранить данные ЖК')));
      },
    });
  }

  private saveTariffAndRental(jkId: string): void {
    const amount = Number(this.tariffAmount()) || 0;
    const lock = Math.min(60, Math.max(1, Math.round(Number(this.lockMinutes()) || 2)));

    this.settingsService.saveTariff(jkId, amount).subscribe({
      next: (res) => {
        // Saved already, even if the rental settings below fail.
        this.initialTariffAmount.set(amount);
        this.recalcSent.set(res.recalc_requests);
        this.settingsService.saveRentalSettings(jkId, { lock_duration_minutes: lock }).subscribe({
          next: () => {
            this.saving.set(false);
            this.lockMinutes.set(lock);
            this.saveMessage.set(
              res.recalc_requests > 0
                ? `Тариф сохранён. Запрос на перерасчёт отправлен арендаторам: ${res.recalc_requests}.`
                : 'Настройки сохранены',
            );
            // A plain confirmation fades; the recalculation notice stays so the link can be used.
            if (res.recalc_requests === 0) setTimeout(() => this.saveMessage.set(''), 3000);
          },
          error: (err) => {
            this.saving.set(false);
            const reason = err?.error?.error || 'Не удалось сохранить настройки аренды';
            this.problem.set({
              field: /Время брони/.test(reason) ? 'lock' : null,
              message:
                res.recalc_requests > 0
                  ? `${reason}. Тариф сохранён, запросов на перерасчёт отправлено: ${res.recalc_requests}.`
                  : reason,
            });
          },
        });
      },
      error: (err) => {
        this.saving.set(false);
        this.problem.set({ field: err?.status === 400 ? 'tariff' : null, message: 'Не удалось сохранить тариф' });
      },
    });
  }

  formatMoney(value: number): string {
    return new Intl.NumberFormat('ru-RU').format(value) + ' ₸';
  }
}
