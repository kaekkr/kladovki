import { Injectable, inject, signal } from '@angular/core';

import { RequestService } from '../../../core/services/request';

/** Sidebar counters; pages call refresh() after resolving a заявка or blocking a resident. */
@Injectable({ providedIn: 'root' })
export class AdminBadges {
  private requests = inject(RequestService);

  readonly openRequests = signal(0);

  refresh(): void {
    this.requests.openCount().subscribe({
      next: (r) => this.openRequests.set(r.open),
      error: () => this.openRequests.set(0),
    });
  }
}
