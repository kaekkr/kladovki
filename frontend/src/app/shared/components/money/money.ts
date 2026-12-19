import { Component, computed, input } from '@angular/core';

import { formatTenge } from '../../../core/utils/date-format';

/**
 * An amount with its ₸, kept on one line wherever it fits. Only an amount wider than the whole
 * line wraps, between groups of digits, and the last group always keeps the ₸ (styles: app-money).
 */
@Component({
  selector: 'app-money',
  template: '{{ text() }}',
})
export class Money {
  value = input.required<number>();
  /** Ordinary spaces between the groups allow a break there; the one before ₸ stays unbreakable. */
  text = computed(() => formatTenge(this.value()).replace(/\s(?=\d)/g, ' '));
}
