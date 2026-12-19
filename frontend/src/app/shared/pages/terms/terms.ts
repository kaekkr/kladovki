import { Component, computed, inject } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { AgreementDoc } from '../../../core/models/legal';
import { AgreementView } from '../../components/agreement/agreement';

/** Public page with an agreement: /terms/resident_terms, /terms/osi_rules. */
@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [AgreementView],
  template: `
    <main
      class="mx-auto min-h-dvh w-full max-w-3xl pb-[calc(32px+var(--sab))] pl-[calc(16px+var(--sal))] pr-[calc(16px+var(--sar))] pt-[calc(12px+var(--sat))]"
    >
      <h1 class="sr-only">{{ doc() === 'osi_rules' ? 'Регламент для ОСИ' : 'Пользовательское соглашение' }}</h1>
      <button type="button" (click)="back()" class="text-link mb-2">
        <i class="fas fa-arrow-left" aria-hidden="true"></i> Назад
      </button>
      <div class="card card-pad">
        <app-agreement [doc]="doc()" />
      </div>
    </main>
  `,
})
export class Terms {
  private location = inject(Location);
  private params = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('doc'))));
  doc = computed<AgreementDoc>(() => (this.params() === 'osi_rules' ? 'osi_rules' : 'resident_terms'));

  back(): void {
    this.location.back();
  }
}
