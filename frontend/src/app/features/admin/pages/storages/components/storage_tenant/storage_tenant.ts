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
    <p class="mb-3 text-xs font-medium uppercase tracking-wide text-brand-muted">Арендатор</p>
    @if (rental.isLoading()) {
      <div class="h-20 animate-pulse rounded-lg bg-brand-elevated"></div>
    } @else if (rental.error()) {
      <app-load-error message="Не удалось загрузить арендатора." (retry)="rental.reload()" />
    } @else if (rental.value(); as r) {
      <app-tenant-card [rental]="r" />
      <a
        routerLink="/admin/rentals"
        [queryParams]="{ rental: r.id }"
        class="mt-3 inline-block text-sm font-medium text-brand-accent hover:underline"
      >
        Открыть аренду →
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
