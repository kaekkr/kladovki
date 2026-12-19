import { Directive, output, signal } from '@angular/core';

/**
 * Closes a dialog by a click on the dimmed page around it. The press must start there too:
 * selecting text in a field and letting go outside the dialog must not throw the input away.
 */
@Directive({
  selector: '[appBackdropClose]',
  standalone: true,
  host: {
    '(pointerdown)': 'pressed.set($event.target === $event.currentTarget)',
    '(click)': 'onClick($event)',
  },
})
export class BackdropClose {
  appBackdropClose = output<void>();
  protected pressed = signal(false);

  protected onClick(event: Event): void {
    if (this.pressed() && event.target === event.currentTarget) this.appBackdropClose.emit();
    this.pressed.set(false);
  }
}
