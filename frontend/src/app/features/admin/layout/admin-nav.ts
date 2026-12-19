import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * Phones and tablets: the full admin menu is a slide-out drawer behind «Ещё»;
 * from 1200 px it is a fixed sidebar (see styles/shell.css).
 */
@Injectable({ providedIn: 'root' })
export class AdminNav {
  readonly open = signal(false);
  /** 1200 px, as in styles/shell.css: the menu is a fixed sidebar, not a drawer. */
  readonly wide = signal(typeof matchMedia === 'function' && matchMedia('(min-width: 1200px)').matches);

  constructor() {
    if (typeof matchMedia === 'function') {
      matchMedia('(min-width: 1200px)').addEventListener('change', (e) => this.wide.set(e.matches));
    }
    inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.open.set(false));
  }

  /** A closed drawer must not be reachable by keyboard or screen reader. */
  hidden(): boolean {
    return !this.wide() && !this.open();
  }

  toggle(): void {
    this.open.update((v) => !v);
  }

  close(): void {
    this.open.set(false);
  }
}
