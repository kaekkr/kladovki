import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AdminNav } from './admin-nav';
import { AdminSidebar } from './sidebar/sidebar';
import { AdminTabs } from './tabs/tabs';

@Component({ imports: [AdminSidebar, AdminTabs], template: '<app-admin-sidebar /><app-admin-tabs />' })
class Host {}

@Component({ template: '' })
class Page {}

describe('ОСИ menu drawer', () => {
  let fixture: ComponentFixture<Host>;
  let menu: HTMLElement;
  let more: HTMLButtonElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: Page }]),
        { provide: AuthService, useValue: { currentUser: signal({ full_name: 'Тест', role: 'admin' }) } },
      ],
    });
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    TestBed.inject(AdminNav).wide.set(false);
    fixture.detectChanges();
    menu = fixture.nativeElement.querySelector('#admin-menu');
    more = fixture.nativeElement.querySelector('[aria-controls="admin-menu"]');
  });
  afterEach(() => fixture.nativeElement.remove());

  const expectClosed = () => {
    expect(menu.hasAttribute('inert')).toBe(true);
    expect(menu.getAttribute('aria-hidden')).toBe('true');
    expect(menu.hasAttribute('role')).toBe(false);
    expect(menu.hasAttribute('aria-modal')).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('false');
  };
  const open = async () => {
    more.focus();
    more.click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  };

  it('is out of reach while closed, and a modal dialog while open', async () => {
    expectClosed();
    await open();
    expect(menu.hasAttribute('inert')).toBe(false);
    expect(menu.hasAttribute('aria-hidden')).toBe(false);
    expect(menu.getAttribute('role')).toBe('dialog');
    expect(menu.getAttribute('aria-modal')).toBe('true');
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on Escape and gives focus back to «Ещё»', async () => {
    await open();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expectClosed();
    expect(document.activeElement).toBe(more);
  });

  it('closes when another page opens', async () => {
    await open();
    await TestBed.inject(Router).navigateByUrl('/admin/rentals');
    fixture.detectChanges();
    expectClosed();
  });

  it('is an ordinary sidebar on a wide screen', () => {
    TestBed.inject(AdminNav).wide.set(true);
    fixture.detectChanges();
    expect(menu.hasAttribute('inert')).toBe(false);
    expect(menu.hasAttribute('aria-hidden')).toBe(false);
    expect(menu.hasAttribute('role')).toBe(false);
  });
});
