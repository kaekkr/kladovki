import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultCount } from './result-count';

describe('ResultCount', () => {
  let fixture: ComponentFixture<ResultCount>;
  const set = (query: string, count: number | null) => {
    fixture.componentRef.setInput('query', query);
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
  };
  const said = () => {
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[role=status]').textContent;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(ResultCount);
    set('', null);
  });
  afterEach(() => vi.useRealTimers());

  it('says nothing about the first load or a refresh', () => {
    set('', 12);
    expect(said()).toBe('');
    set('', 11);
    expect(said()).toBe('');
  });

  it('announces once, after typing stops', () => {
    set('', 12);
    set('т', 12);
    vi.advanceTimersByTime(300);
    set('т-1', 4);
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(said()).toBe('Найдено: 4');
  });

  it('says when nothing is found', () => {
    set('нет такой', 0);
    expect(said()).toBe('Ничего не найдено');
  });

  it('waits for the server when a filter reloads the list', () => {
    set('', 5);
    set('december', null);
    expect(said()).toBe('');
    set('december', 2);
    expect(said()).toBe('Найдено: 2');
  });

  it('clears the old number first, so the same number is read again', () => {
    set('a', 3);
    expect(said()).toBe('Найдено: 3');
    set('b', 3);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(said()).toBe('Найдено: 3');
  });
});
