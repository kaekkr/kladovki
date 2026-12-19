import { Component, computed, input, model, signal } from '@angular/core';

import { AgreementDoc } from '../../../core/models/legal';
import { FocusTrap } from '../../directives/focus-trap';
import { AgreementView } from '../agreement/agreement';
import { BackdropClose } from '../../directives/backdrop-close';

/** Where the label may be hyphenated; used only with very large text (styles: .consent). */
const SYLLABLES = [
  'при-ни-маю',
  'Поль-зо-ва-тель-ское',
  'со-гла-ше-ние',
  'пра-ви-ла',
  'арен-ды',
  'кла-до-вых',
];

function withSoftHyphens(text: string): string {
  return SYLLABLES.reduce((t, word) => t.replaceAll(word.replaceAll('-', ''), word.replaceAll('-', '\u00ad')), text);
}

/**
 * "I accept the agreement" checkbox. Per the product owner, ticking it at
 * registration / payment is the rental contract, so the full text is one tap away.
 */
@Component({
  selector: 'app-consent-checkbox',
  standalone: true,
  imports: [BackdropClose, AgreementView, FocusTrap],
  host: { '(document:keydown.escape)': 'open.set(false)' },
  template: `
    <div class="consent">
      <div class="consent-row">
        <input
          type="checkbox"
          name="acceptedRules"
          [id]="inputId"
          [attr.aria-label]="label()"
          [checked]="checked()"
          (change)="checked.set($any($event.target).checked)"
          class="h-6 w-6 shrink-0 cursor-pointer accent-brand-accent"
        />
        <div class="min-w-0">
          <label [for]="inputId" class="consent-label">{{ hyphenated() }}</label>
          <button type="button" (click)="open.set(true)" class="text-link text-left" aria-haspopup="dialog">Прочитать текст</button>
        </div>
      </div>
    </div>

    @if (open()) {
      <div class="dialog-dim" (appBackdropClose)="open.set(false)">
        <div
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="linkText()"
          class="dialog dialog-wide overflow-hidden"
          appFocusTrap
        >
          <div class="min-h-0 flex-1 overflow-y-auto pr-1" tabindex="0" role="region" aria-label="Текст соглашения">
            <app-agreement [doc]="doc()" />
          </div>
          <div class="grid gap-2.5 border-t border-brand-line pt-4 sm:grid-cols-2">
            <button type="button" (click)="checked.set(true); open.set(false)" class="btn btn-primary">
              Принимаю
            </button>
            <button type="button" (click)="open.set(false)" class="btn btn-outline">Закрыть</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConsentCheckbox {
  doc = input<AgreementDoc>('resident_terms');
  prefix = input('Я принимаю');
  linkText = input('Пользовательское соглашение и правила аренды кладовых');
  /** The checkbox is named by the plain text, without the invisible hyphens. */
  label = computed(() => `${this.prefix()} ${this.linkText()}`);
  hyphenated = computed(() => withSoftHyphens(this.label()));
  checked = model(false);
  open = signal(false);

  private static seq = 0;
  readonly inputId = `consent-${ConsentCheckbox.seq++}`;
}
