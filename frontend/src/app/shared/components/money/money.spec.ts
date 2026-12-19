import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Money } from './money';

describe('Money', () => {
  const show = (value: number) => {
    const fixture = TestBed.createComponent(Money);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent;
  };

  it('never separates the last digits from the ₸', () => {
    expect(show(0)).toBe('0\u00a0₸');
    expect(show(27000)).toBe('27 000\u00a0₸');
  });

  it('lets a very long amount break only between groups of digits', () => {
    expect(show(1234567890)!.split(' ')).toEqual(['1', '234', '567', '890\u00a0₸']);
  });
});
