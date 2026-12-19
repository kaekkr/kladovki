import { Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PageFocus, PageTitle } from './page-navigation';

@Component({ template: '<main id="one"><button id="in">x</button></main>' })
class One {}
@Component({ template: '<main id="two">2</main>' })
class Two {}

describe('page navigation', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'one', title: 'Аренды', component: One },
          { path: 'two', title: 'Платежи', component: Two },
        ]),
        { provide: TitleStrategy, useExisting: PageTitle },
      ],
    });
    TestBed.inject(PageFocus).start();
    harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement);
    await harness.navigateByUrl('/one');
  });

  afterEach(() => harness.fixture.nativeElement.remove());

  it('names the page in the title', async () => {
    expect(TestBed.inject(Title).getTitle()).toBe('Аренды — Кладовки');
    await harness.navigateByUrl('/two');
    expect(TestBed.inject(Title).getTitle()).toBe('Платежи — Кладовки');
  });

  it('moves focus to the new page, but not on the first load', async () => {
    expect(document.activeElement).toBe(document.body);
    await harness.navigateByUrl('/two');
    await vi.waitFor(() => expect((document.activeElement as HTMLElement).id).toBe('two'));
  });

  it('leaves focus alone when only the query changes', async () => {
    const button = document.querySelector<HTMLElement>('#in')!;
    button.focus();
    await harness.navigateByUrl('/one?rental=1');
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(button);
  });
});
