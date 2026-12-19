import { DOCUMENT } from '@angular/common';
import { Injectable, Injector, afterNextRender, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';

const APP_NAME = 'Кладовки';

/** «Аренды — Кладовки» in the tab; the landing page keeps the title from index.html. */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private title = inject(Title);
  private landing = this.title.getTitle();

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    this.title.setTitle(page ? `${page} — ${APP_NAME}` : this.landing);
  }
}

/**
 * The app changes pages without a reload, so nothing tells a screen reader about it.
 * After a move to another page focus goes to its content, unless the page has placed it already.
 */
@Injectable({ providedIn: 'root' })
export class PageFocus {
  private router = inject(Router);
  private document = inject(DOCUMENT);
  private injector = inject(Injector);
  private path: string | null = null;

  start(): void {
    this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      const [path] = event.urlAfterRedirects.split(/[?#]/);
      const moved = this.path !== null && this.path !== path;
      this.path = path;
      if (!moved || event.urlAfterRedirects.includes('#')) return;
      // After the render: a menu drawer that closes on navigation is gone by then.
      afterNextRender(() => this.focusPage(), { injector: this.injector });
    });
  }

  private focusPage(): void {
    const main = this.document.querySelector('main');
    if (!main || main.contains(this.document.activeElement)) return;
    if (this.document.querySelector('[aria-modal="true"]')) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  }
}
