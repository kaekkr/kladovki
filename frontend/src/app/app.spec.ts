import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './app';

@Component({ template: 'Первый экран' })
class FirstPage {}

describe('App start screen', () => {
  afterEach(() => document.getElementById('start-screen')?.remove());

  it('stays while the session check waits and goes away with the first page', async () => {
    const screen = document.createElement('div');
    screen.id = 'start-screen';
    document.body.append(screen);
    const check = new Subject<boolean>();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '', component: FirstPage, canActivate: [() => check] }])],
    });
    const fixture = TestBed.createComponent(App);
    const opened = TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve)); // not whenStable: it waits for the check itself
    expect(screen.isConnected).toBe(true);

    check.next(true);
    await opened;
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Первый экран');
    expect(screen.isConnected).toBe(false);
  });
});
