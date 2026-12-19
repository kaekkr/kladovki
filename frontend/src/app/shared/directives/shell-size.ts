import { DestroyRef, Directive, ElementRef, inject, input, OnInit } from '@angular/core';

/**
 * Publishes the real size of a fixed menu as `--<name>-h` and `--<name>-w`, so the page keeps clear of it
 * when the phone's font setting makes the menu taller or wider. styles/shell.css has the usual sizes as fallback.
 */
@Directive({ selector: '[appShellSize]', standalone: true })
export class ShellSize implements OnInit {
  name = input.required<string>({ alias: 'appShellSize' });

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => this.publish(this.host.offsetWidth, this.host.offsetHeight));
    observer.observe(this.host, { box: 'border-box' });
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      this.publish(0, 0);
    });
  }

  /** A hidden menu has no size: fall back to the stylesheet. */
  private publish(width: number, height: number): void {
    const root = document.documentElement.style;
    const sizes: [string, number][] = [
      [`--${this.name()}-w`, width],
      [`--${this.name()}-h`, height],
    ];
    for (const [property, size] of sizes) {
      if (size) root.setProperty(property, `${size}px`);
      else root.removeProperty(property);
    }
  }
}
