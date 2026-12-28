import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { floorLabel } from '../../../../../core/utils/floor';
import { storageStatusLabel } from '../../../../../core/utils/storage-status';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../../../../core/auth/auth.service';
import { StorageService } from '../../../../../core/services/storage';
import { SettingsService } from '../../../../../core/services/settings';
import { Storage } from '../../../../../core/models/storage';
import { RentalService } from '../../../../../core/services/rental';
import { canBook } from '../../../../../core/utils/resident-display';
import { formatArea } from '../../../../../core/utils/area';
import { renewalPrice } from '../../../../../core/utils/rental-display';
import { LoadError } from '../../../../../shared/components/load-error/load-error';
import { Money } from '../../../../../shared/components/money/money';
import { StoragePhoto } from '../../../../../shared/components/storage-photo/storage-photo';

@Component({
  selector: 'app-client-storage-details',
  standalone: true,
  imports: [Money, RouterLink, DatePipe, LoadError, StoragePhoto],
  templateUrl: './storage-details.html',
})
export class ClientStorageDetails {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private storageService = inject(StorageService);
  private settingsService = inject(SettingsService);
  private rentalService = inject(RentalService);
  private destroyRef = inject(DestroyRef);

  renting = signal(false);
  rentalError = signal<string | null>(null);

  loading = signal(true);
  error = signal(false);
  /** 404 → «Кладовка не найдена»; other failures → «Повторить». */
  notFound = signal(false);

  storage = signal<Storage | null>(null);
  tariff = signal(0);
  private now = signal(Date.now());

  transferInvitation = computed(() => {
    const storage = this.storage();
    const userIin = this.auth.currentUser()?.iin;
    return !!storage?.transfer_to_iin && !!userIin &&
      storage.transfer_to_iin === userIin && !!storage.transfer_until &&
      new Date(storage.transfer_until).getTime() > this.now();
  });

  /** Only owners who passed the ownership check may book. */
  approved = computed(() => canBook(this.auth.currentUser()));

  canRent = computed(() => {
    const storage = this.storage();
    if (!storage) return false;
    // A pending booking (awaiting payment) blocks renting for everyone,
    // including the user a storage is being transferred to.
    if (storage.status === 'locked') return false;
    if (!storage.transfer_to_iin) return storage.status === 'free';
    if (!this.transferInvitation() || !storage.transfer_until) return false;
    const transferStartsAt = new Date(storage.transfer_until).getTime() - 14 * 86400000;
    return this.now() >= transferStartsAt;
  });

  selectedPeriod = signal(1);

  setRentalPeriod(value: number): void {
    const months = Math.floor(Number(value));

    if (!Number.isFinite(months)) {
      this.selectedPeriod.set(1);
      return;
    }

    this.selectedPeriod.set(Math.min(120, Math.max(1, months)));
  }

  pricePerMonth = computed(() => {
    const currentStorage = this.storage();

    if (!currentStorage || !this.tariff()) {
      return 0;
    }

    // Same as the server: round(area × tariff).
    return renewalPrice(currentStorage.area, this.tariff(), 1);
  });

  totalPrice = computed(() => {
    return this.pricePerMonth() * this.selectedPeriod();
  });

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), 30_000);
    this.destroyRef.onDestroy(() => clearInterval(clock));
    this.load();
  }

  area = formatArea;

  floorLabel = floorLabel;

  statusLabel = storageStatusLabel;

  load(): void {
    const storageId = this.route.snapshot.paramMap.get('id');
    const user = this.auth.currentUser();

    if (!storageId || !user?.jk_id) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }

    this.loading.set(true);
    this.error.set(false);
    this.notFound.set(false);

    this.storageService.getById(storageId).subscribe({
      next: (storage) => {
        this.storage.set(storage);

        this.settingsService.getTariff(user.jk_id!).subscribe({
          next: (tariff) => {
            this.tariff.set(tariff.amount);
            this.loading.set(false);
          },
          error: () => {
            this.tariff.set(0);
            this.loading.set(false);
          },
        });
      },
      error: (err) => {
        this.storage.set(null);
        this.loading.set(false);
        this.error.set(true);
        this.notFound.set(err?.status === 404);
      },
    });
  }

  rent(): void {
    const currentStorage = this.storage();

    if (!currentStorage || !this.canRent()) {
      return;
    }

    this.renting.set(true);
    this.rentalError.set(null);

    this.rentalService.lockStorage(currentStorage.id, this.selectedPeriod()).subscribe({
      next: (rental) => {
        this.renting.set(false);

        this.router.navigate(['/app/rentals', rental.id]);
      },
      error: (error) => {
        this.renting.set(false);

        if (error.status === 403) {
          this.rentalError.set(error.error?.error || 'Бронирование доступно только собственникам.');
          return;
        }

        if (error.status === 409) {
          this.rentalError.set(
            // «у вас уже есть неоплаченная бронь», «предыдущий арендатор не оплатил…»
            error.error?.error || 'Кладовка уже забронирована — ожидается подтверждение оплаты.',
          );

          this.load();
          return;
        }

        this.rentalError.set('Не удалось забронировать кладовку. Попробуйте ещё раз.');
      },
    });
  }
}
