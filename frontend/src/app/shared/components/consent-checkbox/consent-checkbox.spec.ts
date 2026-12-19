import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ConsentCheckbox } from './consent-checkbox';

describe('ConsentCheckbox', () => {
  const create = () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(ConsentCheckbox);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, box: el.querySelector('input')!, label: el.querySelector('label')!, el };
  };
  const text = 'Я принимаю Пользовательское соглашение и правила аренды кладовых';

  it('hyphenates the label by syllable but names the checkbox with the plain text', () => {
    const { box, label } = create();
    expect(label.textContent).toContain('Поль\u00adзо\u00adва\u00adтель\u00adское со\u00adгла\u00adше\u00adние');
    expect(label.textContent!.replaceAll('\u00ad', '')).toBe(text);
    expect(box.getAttribute('aria-label')).toBe(text);
  });

  it('is ticked through its label, and comes before the link to the text', () => {
    const { fixture, box, label, el } = create();
    document.body.append(el);
    label.click();
    expect(fixture.componentInstance.checked()).toBe(true);
    expect(label.control).toBe(box);
    expect([...el.querySelectorAll('input, button')].map((e) => e.tagName)).toEqual(['INPUT', 'BUTTON']);
    el.remove();
  });
});
