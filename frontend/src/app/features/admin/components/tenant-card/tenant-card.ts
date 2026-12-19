import { Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';

import { Rental } from '../../../../core/models/rental';
import { formatTenge } from '../../../../core/utils/date-format';
import { formatPhone } from '../../../../core/utils/phone';
import { rentalProperty } from '../../../../core/utils/resident-display';
import { CallButton } from '../../../../shared/components/call-button/call-button';

/** Who rents a unit: name, apartment, phone with a call button, and what is awaited from them. */
@Component({
  selector: 'app-tenant-card',
  standalone: true,
  imports: [CallButton, DatePipe],
  templateUrl: './tenant-card.html',
})
export class TenantCard {
  rental = input.required<Rental>();

  property = computed(() => rentalProperty(this.rental()));
  phone = computed(() => formatPhone(this.rental().user_phone));
  /** Only a running rental can still be extended or refunded. */
  choice = computed(() =>
    this.rental().status === 'active' ? (this.rental().tariff_choice ?? null) : null,
  );
  money = formatTenge;
}
