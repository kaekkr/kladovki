import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShellSize } from './shell-size';

@Component({ imports: [ShellSize], template: '<nav appShellSize="shell-nav"></nav>' })
class Host {}

describe('ShellSize', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('publishes the size of the menu, and clears it when the menu is hidden or gone', () => {
    let resized = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const nav = fixture.nativeElement.querySelector('nav');
    const size = (width: number, height: number) => {
      Object.defineProperty(nav, 'offsetWidth', { value: width, configurable: true });
      Object.defineProperty(nav, 'offsetHeight', { value: height, configurable: true });
      resized();
    };
    const root = document.documentElement.style;

    size(393, 132);
    expect(root.getPropertyValue('--shell-nav-h')).toBe('132px');
    expect(root.getPropertyValue('--shell-nav-w')).toBe('393px');
    size(0, 0);
    expect(root.getPropertyValue('--shell-nav-h')).toBe('');

    size(92, 800);
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
    expect(root.getPropertyValue('--shell-nav-w')).toBe('');
  });
});
