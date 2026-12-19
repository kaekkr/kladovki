import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { BackdropClose } from './backdrop-close';

@Component({
  imports: [BackdropClose],
  template: `<div id="dim" (appBackdropClose)="closed.set(true)"><input id="field" /></div>`,
})
class Host {
  closed = signal(false);
}

describe('BackdropClose', () => {
  let host: Host;
  let root: HTMLElement;
  const fire = (id: string, type: string) =>
    root.querySelector('#' + id)!.dispatchEvent(new MouseEvent(type, { bubbles: true }));

  beforeEach(() => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    host = fixture.componentInstance;
    root = fixture.nativeElement;
  });

  it('closes on a click on the dimmed page', () => {
    fire('dim', 'pointerdown');
    fire('dim', 'click');
    expect(host.closed()).toBe(true);
  });

  it('stays open when text selection ends outside the dialog', () => {
    fire('field', 'pointerdown');
    fire('dim', 'click');
    expect(host.closed()).toBe(false);
  });

  it('stays open on a click inside', () => {
    fire('field', 'pointerdown');
    fire('field', 'click');
    expect(host.closed()).toBe(false);
  });
});
