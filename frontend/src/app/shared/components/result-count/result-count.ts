import { Component, effect, input, signal, untracked } from '@angular/core';

/** Long enough for a pause in typing, so the count is not read after every letter. */
const PAUSE_MS = 700;

/**
 * Tells a screen reader how many rows are left after a search or a filter. Sighted users see the list.
 * Keep it outside the loading and empty branches: a live region must exist before its text changes.
 */
@Component({
  selector: 'app-result-count',
  standalone: true,
  host: { class: 'contents' },
  template: `<p role="status" class="sr-only">{{ text() }}</p>`,
})
export class ResultCount {
  /** Rows shown now; null while the list is loading or has failed. */
  count = input.required<number | null>();
  /** The search text and filters. Only their change is announced, not the first load or a refresh. */
  query = input.required<string>();

  text = signal('');
  private announced: string | null = null;

  constructor() {
    effect((onCleanup) => {
      const query = this.query();
      const count = this.count();
      this.announced ??= query;
      if (query === this.announced) return;
      untracked(() => this.text.set('')); // the same number after another search is news too
      if (count === null) return;
      const timer = setTimeout(() => {
        this.announced = query;
        this.text.set(count === 0 ? 'Ничего не найдено' : `Найдено: ${count}`);
      }, PAUSE_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
