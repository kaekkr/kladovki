import { Directive, ElementRef, OnDestroy, booleanAttribute, effect, inject, input } from '@angular/core';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';

/**
 * Keeps keyboard focus inside an open dialog or drawer and gives it back when it closes.
 * Focus starts on `[data-autofocus]`, otherwise on the container itself, so a screen reader
 * announces the dialog and an accidental «Enter» presses nothing.
 */
@Directive({
  selector: '[appFocusTrap]',
  standalone: true,
  host: {
    '(document:keydown.tab)': 'onTab($any($event))',
    '(document:keydown.shift.tab)': 'onTab($any($event))',
  },
})
export class FocusTrap implements OnDestroy {
  appFocusTrap = input(true, { transform: (v: unknown) => v === '' || booleanAttribute(v) });

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private before: HTMLElement | null = null;

  /** Open traps, the topmost last: only that one reacts to Tab. */
  private static open: readonly FocusTrap[] = [];

  constructor() {
    effect((onCleanup) => {
      if (!this.appFocusTrap()) return;
      this.before = document.activeElement as HTMLElement | null;
      FocusTrap.open = [...FocusTrap.open, this];
      const timer = setTimeout(() => this.enter());
      onCleanup(() => {
        clearTimeout(timer);
        this.restore();
      });
    });
  }

  ngOnDestroy(): void {
    this.restore();
  }

  onTab(event: KeyboardEvent): void {
    if (!this.appFocusTrap() || FocusTrap.open.at(-1) !== this) return;
    const items = this.items();
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (!this.host.contains(current)) {
      // Focus fell out (e.g. a click on the dimmed page): bring it back.
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && (current === first || current === this.host)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private enter(): void {
    // A click on the dialog's own text keeps focus inside it instead of dropping it to the page.
    if (!this.host.hasAttribute('tabindex')) this.host.setAttribute('tabindex', '-1');
    if (this.host.contains(document.activeElement)) return;
    const start = this.host.querySelector<HTMLElement>('[data-autofocus]') ?? this.host;
    start.focus({ preventScroll: true });
  }

  private items(): HTMLElement[] {
    return Array.from(this.host.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
  }

  /** The opener can still be disabled while its dialog closes (cancelled payment): try once more after the update. */
  private retry(next: HTMLElement): void {
    if (document.activeElement !== document.body) return;
    next.focus({ preventScroll: true });
    if (document.activeElement !== next) document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
  }

  private restore(): void {
    const covered = FocusTrap.open.includes(this) && FocusTrap.open.at(-1) !== this;
    FocusTrap.open = FocusTrap.open.filter((trap) => trap !== this);
    const target = this.before;
    this.before = null;
    if (covered || !target) return; // a dialog above keeps the focus
    // No opener (the forced password change) or it is gone (a deleted room): go to the page, not to nowhere.
    const next = target.isConnected && target !== document.body ? target : (FocusTrap.open.at(-1)?.host ?? document.querySelector<HTMLElement>('main'));
    next?.focus({ preventScroll: true });
    if (next && document.activeElement !== next) setTimeout(() => this.retry(next));
  }
}
