import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The door sign with the service name; links home. */
@Component({
  selector: 'app-logo',
  standalone: true,
  imports: [RouterLink],
  host: { class: 'contents' },
  template: `
    <a [routerLink]="link()" class="logo">
      <svg viewBox="0 0 26 30" width="26" height="30" aria-hidden="true">
        <rect width="26" height="30" rx="3" [attr.fill]="onPaint() ? '#fff' : '#0c4a45'" />
        <rect x="5" y="5" width="16" height="8" rx="1.5" [attr.fill]="onPaint() ? '#07332f' : '#fff'" />
        <circle cx="20" cy="20" r="1.8" [attr.fill]="onPaint() ? '#07332f' : '#fff'" />
      </svg>
      Кладовки
    </a>
  `,
})
export class Logo {
  link = input('/');
  onPaint = input(false);
}
