import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { RentalService } from '../../../../../../core/services/rental';
import { LoadError } from '../../../../../../shared/components/load-error/load-error';
import { TenantCard } from '../../../../components/tenant-card/tenant-card';

/** The tenant of an occupied unit, loaded when its card opens. */
@Component({
  selector: 'app-storage-tenant',
  standalone: true,
  imports: [LoadError, RouterLink, TenantCard],
  template: `
    <h3 class="mb-2 text-sm">Арендатор</h3>
    @if (rental.isLoading()) {
      <div class="skeleton h-20" role="status" aria-label="Загрузка"></div>
    } @else if (rental.error()) {
      <app-load-error message="Не удалось загрузить арендатора." (retry)="rental.reload()" />
    } @else if (rental.value(); as r) {
      <app-tenant-card [rental]="r" />
      <a routerLink="/admin/rentals" [queryParams]="{ rental: r.id }" class="text-link mt-2">
        Открыть аренду
        <i class="fas fa-arrow-right" aria-hidden="true"></i>
      </a>
    }
  `,
})
export class StorageTenant {
  private rentals = inject(RentalService);

  storageId = input.required<string>();

  rental = rxResource({
    params: () => this.storageId(),
    stream: ({ params }) => this.rentals.activeByStorage(params),
  });
}
