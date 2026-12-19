import { Component, computed, effect, inject, input, signal } from '@angular/core';

import { Agreement, AgreementDoc, AgreementLang } from '../../../core/models/legal';
import { LegalService } from '../../../core/services/legal';
import { agreementBlocks } from '../../../core/utils/agreement-format';

/** Renders a user agreement with a Русский / Қазақша switch. */
@Component({
  selector: 'app-agreement',
  standalone: true,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      @if (agreement(); as a) {
        <p class="text-xs text-brand-muted">Редакция от {{ a.version }}</p>
      } @else {
        <span></span>
      }
      <div class="seg" role="group" aria-label="Язык текста">
        @for (l of langs; track l.key) {
          <button type="button" (click)="lang.set(l.key)" [attr.aria-pressed]="lang() === l.key" [attr.lang]="l.key">
            {{ l.label }}
          </button>
        }
      </div>
    </div>

    @if (error()) {
      <p role="alert" class="field-error mt-4">Не удалось загрузить текст соглашения.</p>
    } @else if (agreement(); as a) {
      <div [attr.lang]="lang()">
        <h2 class="section-title mt-4">{{ a.title }}</h2>
        <div class="mt-3 max-w-[70ch] space-y-3">
          @for (b of blocks(); track $index) {
            @switch (b.kind) {
              @case ('heading') {
                <h3 class="pt-3 text-sm">{{ b.text }}</h3>
              }
              @case ('clause') {
                <p>{{ b.text }}</p>
              }
              @default {
                <p class="text-brand-muted">{{ b.text }}</p>
              }
            }
          }
        </div>
      </div>
    } @else {
      <div class="skeleton mt-4 h-40"></div>
    }
  `,
})
export class AgreementView {
  private legal = inject(LegalService);

  doc = input.required<AgreementDoc>();
  lang = signal<AgreementLang>('ru');
  langs: { key: AgreementLang; label: string }[] = [
    { key: 'ru', label: 'Русский' },
    { key: 'kk', label: 'Қазақша' },
  ];

  agreement = signal<Agreement | null>(null);
  error = signal(false);
  blocks = computed(() => agreementBlocks(this.agreement()?.text ?? ''));

  constructor() {
    effect(() => {
      const doc = this.doc();
      const lang = this.lang();
      this.error.set(false);
      this.legal.get(doc, lang).subscribe({
        next: (a) => this.agreement.set(a),
        error: () => this.error.set(true),
      });
    });
  }
}
