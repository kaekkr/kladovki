import { Component, input } from '@angular/core';

/**
 * Error under a form field. Give it an id and name that id in the field's aria-describedby:
 * the element is always there, so the link holds before and after the error appears.
 */
@Component({
  selector: 'app-field-error',
  standalone: true,
  host: { '[class.hidden]': '!message()' },
  template: `
    @if (message(); as text) {
      <p role="alert" class="field-error">{{ text }}</p>
    }
  `,
})
export class FieldError {
  message = input<string | null>(null);
}
