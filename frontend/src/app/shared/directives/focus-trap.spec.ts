import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FocusTrap } from './focus-trap';

@Component({
  imports: [FocusTrap],
  template: `
    <button id="opener">Открыть</button>
    @if (open()) {
      <div id="dialog" appFocusTrap>
        <button id="ok">Да</button>
        <button id="off" disabled>Нельзя</button>
        <button id="cancel" data-autofocus>Отмена</button>
      </div>
    }
  `,
})
class Host {
  open = signal(false);
}

const active = () => (document.activeElement as HTMLElement).id;
const tab = (shiftKey = false) => {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
  document.activeElement!.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('FocusTrap', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    // jsdom has no layout: pretend every element is drawn.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('#opener') as HTMLElement).focus();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(active()).toBe('cancel'));
  });

  it('wraps Tab and Shift+Tab inside the dialog and skips disabled buttons', () => {
    expect(tab()).toBe(true);
    expect(active()).toBe('ok');
    expect(tab(true)).toBe(true);
    expect(active()).toBe('cancel');
  });

  it('brings focus back when it fell out of the dialog', () => {
    (document.activeElement as HTMLElement).blur();
    expect(tab()).toBe(true);
    expect(active()).toBe('ok');
  });

  it('returns to an opener that is enabled again only after the dialog has closed', async () => {
    const opener = document.querySelector<HTMLButtonElement>('#opener')!;
    opener.disabled = true;
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    opener.disabled = false;
    await vi.waitFor(() => expect(active()).toBe('opener'));
  });

  it('goes to the page content when the opener is gone', () => {
    const main = document.createElement('main');
    main.tabIndex = -1;
    main.id = 'page';
    document.body.append(main);
    document.querySelector('#opener')!.remove();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(active()).toBe('page');
    main.remove();
  });

  it('goes to the page content when the dialog opened by itself, also without a tabindex on <main>', async () => {
    const main = document.createElement('main');
    main.id = 'page';
    document.body.append(main);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    (document.activeElement as HTMLElement).blur();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(active()).toBe('cancel'));
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(active()).toBe('page');
    main.remove();
  });

  it('does not pull focus away from a field the user has moved to', () => {
    const field = document.createElement('input');
    field.id = 'field';
    document.body.append(field);
    field.focus();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(active()).toBe('field');
    field.remove();
  });

  it('gives focus back when a click in Safari moved it to the container around the dialog', () => {
    const page = fixture.nativeElement as HTMLElement;
    page.tabIndex = -1;
    page.focus();
    expect(document.activeElement).toBe(page);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(active()).toBe('opener');
  });

  it('gives focus back to the button that opened it', () => {
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    expect(active()).toBe('opener');
  });
});
