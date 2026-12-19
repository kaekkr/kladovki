import { Component, computed, input } from '@angular/core';

import { formatPhone, phoneHref } from '../../../core/utils/phone';

/** Opens the phone's dialer with the number filled in; nothing is dialled by itself. */
@Component({
  selector: 'app-call-button',
  standalone: true,
  template: `
    @if (href(); as h) {
      <a [href]="h" [attr.aria-label]="'Позвонить ' + display()" (click)="$event.stopPropagation()" class="btn btn-sm btn-outline">
        <i class="fas fa-phone" aria-hidden="true"></i>
        Позвонить
      </a>
    }
  `,
})
export class CallButton {
  phone = input.required<string>();
  href = computed(() => phoneHref(this.phone()));
  display = computed(() => formatPhone(this.phone()));
}
