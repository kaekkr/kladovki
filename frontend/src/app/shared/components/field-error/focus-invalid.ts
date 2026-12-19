import { ElementRef, Injector, afterNextRender, effect, inject } from '@angular/core';

import { FieldProblem } from '../../../core/utils/field-problem';

/** Moves focus to the field each new problem is about. Call it in the form component's constructor. */
export function focusInvalidField(problem: () => FieldProblem | null): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  effect(() => {
    if (!problem()?.field) return;
    afterNextRender(() => host.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), { injector });
  });
}
