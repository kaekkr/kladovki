import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Login } from './login';

describe('Login offline notice', () => {
  it('goes away once the server answers that the session is over', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'login', component: Login }])],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login?offline=1', Login);
    expect(harness.routeNativeElement?.textContent).toContain('Нет связи с сервером');

    const again = await harness.navigateByUrl('/login?returnUrl=%2Fapp', Login);
    harness.detectChanges();
    expect(again).toBe(page); // the same component instance is reused
    expect(harness.routeNativeElement?.textContent).not.toContain('Нет связи с сервером');
  });
});

describe('Login steps for keyboard and screen reader users', () => {
  let el: HTMLElement;
  let http: HttpTestingController;
  let settle: () => Promise<void>;

  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'login', component: Login }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, Login);
    http = TestBed.inject(HttpTestingController);
    el = harness.routeNativeElement as HTMLElement;
    document.body.append(harness.fixture.nativeElement);
    settle = async () => {
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      harness.detectChanges();
    };
    await settle();
  };
  const type = async (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await settle();
  };
  const invalid = () => [...el.querySelectorAll('[aria-invalid="true"]')].map((e) => e.id);
  const focused = () => document.activeElement?.id;
  const described = () =>
    document
      .activeElement!.getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .join(' ');

  beforeEach(() => document.body.focus());
  afterEach(() => el.remove());

  it('moves focus to the password once the ИИН is known, and names it', async () => {
    await open('/login');
    await type('login', '990101300011');
    await submit();
    expect(el.querySelector('#password')).toBeNull();
    http.expectOne((r) => r.url.includes('iin')).flush({ registered: true });
    await settle();
    expect(focused()).toBe('password');
    expect((document.activeElement as HTMLInputElement).labels![0].textContent).toBe('Пароль');
    expect(described()).toContain('Забыли пароль');
  });

  it('leaves focus on a link the user has moved to while the ИИН was checked', async () => {
    await open('/login');
    await type('login', '990101300011');
    await submit();
    const link = el.querySelector<HTMLAnchorElement>('main a')!;
    link.focus();
    expect(document.activeElement).toBe(link);
    http.expectOne((r) => r.url.includes('iin')).flush({ registered: true });
    await settle();
    expect(el.querySelector('#password')).not.toBeNull();
    expect(document.activeElement).toBe(link);
  });

  it('moves focus to the password when a click in Safari left it on <main>', async () => {
    await open('/login');
    await type('login', '990101300011');
    const main = el.querySelector('main')!;
    main.tabIndex = -1;
    main.focus();
    expect(document.activeElement).toBe(main);
    await submit();
    http.expectOne((r) => r.url.includes('iin')).flush({ registered: true });
    await settle();
    expect(focused()).toBe('password');
  });

  it('moves focus to the password after a phone or email', async () => {
    await open('/login');
    await type('login', 'osi@example.kz');
    await submit();
    expect(focused()).toBe('password');
    expect(invalid()).toEqual([]);
  });

  it('does not take focus when the page opens with the login already filled', async () => {
    await open('/login?login=990101300011');
    http.expectOne((r) => r.url.includes('iin')).flush({ registered: true });
    await settle();
    expect(el.querySelector('#password')).not.toBeNull();
    expect(focused()).not.toBe('password');
  });

  it('marks and focuses the field the error is about', async () => {
    await open('/login');
    await type('login', 'abc');
    await submit();
    expect([focused(), invalid()]).toEqual(['login', ['login']]);
    expect(described()).toContain('Введите ИИН');

    await type('login', 'osi@example.kz');
    await submit();
    await type('password', '123');
    await submit();
    expect([focused(), invalid()]).toEqual(['password', ['password']]);
    expect(described()).toContain('минимум 6');

    await type('password', '123456');
    await submit();
    http.expectOne((r) => r.method === 'POST').flush({ error: 'Неверный логин или пароль' }, { status: 401, statusText: 'x' });
    await settle();
    expect([focused(), invalid()]).toEqual(['password', ['login', 'password']]);
  });

  it('a server failure is announced but blames no field', async () => {
    await open('/login');
    await type('login', '990101300011');
    await submit();
    http.expectOne((r) => r.url.includes('iin')).flush({}, { status: 500, statusText: 'x' });
    await settle();
    expect(invalid()).toEqual([]);
    expect(el.querySelector('#login-error')!.textContent).toContain('недоступен');
    expect(focused()).toBe('login');
  });
});

describe('Login with the ИИН already filled in (expired session)', () => {
  const EXPIRED = '/login?returnUrl=%2Fapp&expired=1&jk=j1&login=990101300011';
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;
  const text = () => harness.routeNativeElement?.textContent;
  const find = <T extends HTMLElement>(selector: string) => harness.routeNativeElement!.querySelector<T>(selector);
  const check = () => http.expectOne((r) => r.url.endsWith('/auth/iin-status'));
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: Login },
          { path: 'auth/register', children: [] },
          { path: 'terms', children: [] },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create(url);
    harness.detectChanges();
  };

  it('asks an existing resident for the password and says the session has expired', async () => {
    await open(EXPIRED);
    const request = check();
    expect(request.request.body).toEqual({ iin: '990101300011' });
    request.flush({ registered: true });
    await settle();
    expect(find('#password')).not.toBeNull();
    expect(text()).toContain('Сессия истекла');
    expect(router.url).toBe(EXPIRED);
  });

  it('sends a resident whose account is gone to registration, keeping the ЖК', async () => {
    await open(EXPIRED);
    check().flush({ registered: false });
    await settle();
    expect(router.url).toBe('/auth/register?iin=990101300011&jk=j1');
  });

  it('lets the resident repeat a check that failed', async () => {
    await open(EXPIRED);
    check().error(new ProgressEvent('offline'));
    await settle();
    expect(text()).toContain('недоступен');
    find<HTMLButtonElement>('button[type=submit]')!.click();
    check().flush({ registered: true });
    await settle();
    expect(find('#password')).not.toBeNull();
  });

  it('goes straight to the password for a phone or email', async () => {
    for (const login of ['%2B77009990000', 'osi@example.kz']) {
      TestBed.resetTestingModule();
      await open(`/login?login=${login}`);
      http.expectNone(() => true);
      expect(find('#password')).not.toBeNull();
    }
  });

  it('drops the answer when the login is edited or the page is left', async () => {
    await open(EXPIRED);
    const edited = check();
    find('#login')!.dispatchEvent(new Event('input'));
    await settle();
    expect(edited.cancelled).toBe(true);
    expect(find<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);

    find<HTMLButtonElement>('button[type=submit]')!.click();
    const left = check();
    await router.navigateByUrl('/terms');
    expect(left.cancelled).toBe(true);
  });
});
