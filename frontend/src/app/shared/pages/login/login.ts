import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { homeFor, safeReturnUrl } from '../../../core/auth/return-url';

import { HouseArt } from '../../components/house-art/house-art';
import { Logo } from '../../components/logo/logo';
import { AuthService } from '../../../core/auth/auth.service';
import { classifyLogin } from '../../../core/utils/login-input';
import { isNativeApp } from '../../../core/auth/native-start.guard';

/**
 * Step 1: resident enters IIN (OSI admin — email). Step 2: password.
 * An IIN without an account goes to the first-login screen.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, Logo, HouseArt],
  templateUrl: './login.html',
})
export class Login {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private iinCheck?: Subscription;

  errorMessage = signal<string | null>(null);
  /** A refused sign-in can be either field's fault, so then both are marked. */
  wrong = signal<'login' | 'password' | 'both' | null>(null);
  isLoading = signal<boolean>(false);
  showPassword = signal<boolean>(false);
  step = signal<'identify' | 'password'>('identify');
  /** Android app: no links to the marketing site. */
  readonly native = isNativeApp();

  /** JK from the OSI's QR link, carried to first-login registration. */
  private jk = this.route.snapshot.queryParamMap.get('jk') ?? '';

  form = this.fb.nonNullable.group({
    login: [this.route.snapshot.queryParamMap.get('login') ?? '', [Validators.required]],
    password: [''],
  });

  /** Live, not a snapshot: «Повторить» can come back to this same page with other params. */
  private query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  /** Set by the HTTP interceptor when a 401 sent the user back here. */
  sessionExpired = computed(() => this.query().get('expired') === '1');

  /** The session check got no answer: the user may still be signed in. */
  offline = computed(() => this.query().get('offline') === '1');
  retrying = signal(false);
  stillOffline = signal(false);

  /** Opens the requested page again; the guard repeats the session check. */
  retrySession(): void {
    const wanted = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
    const safe = /^\/(?![/\\])/.test(wanted) ? wanted : '/';
    this.retrying.set(true);
    this.stillOffline.set(false);
    this.router
      .navigateByUrl(this.native || safe !== '/' ? safe : '/app')
      .catch(() => false)
      .then(() => {
        this.retrying.set(false);
        this.stillOffline.set(this.offline());
      });
  }

  private loginValue = toSignal(this.form.controls.login.valueChanges, {
    initialValue: this.form.controls.login.value,
  });
  /** Only residents (ИИН) get the «обратитесь в ОСИ» hint; the ОСИ themselves don't. */
  isResidentLogin = computed(() => classifyLogin(this.loginValue()) === 'iin');

  constructor() {
    if (this.isResidentLogin()) {
      this.checkIin(this.form.controls.login.value.trim(), true);
    } else if (this.form.controls.login.value) {
      this.step.set('password');
    }
  }

  /** Typing a different login goes back to step 1 (the IIN must be checked again). */
  onLoginEdited(): void {
    if (this.iinCheck && !this.iinCheck.closed) {
      this.iinCheck.unsubscribe();
      this.isLoading.set(false);
    }
    if (this.step() !== 'password') return;
    this.step.set('identify');
    this.form.controls.password.setValue('');
    this.clearError();
  }

  private clearError(): void {
    this.errorMessage.set(null);
    this.wrong.set(null);
  }

  /** The field is named aloud when it gets focus, so a screen reader hears that the password is asked for. */
  private focusField(id: 'login' | 'password'): void {
    const focus = () => {
      // The answer can be slow: do not pull the user back from a link they have moved to.
      // Safari does not focus a clicked button but the container around it: that is not moving away.
      const form = this.host.querySelector('form');
      const current = document.activeElement;
      if (current && !form?.contains(current) && !current.contains(form)) return;
      this.host.querySelector<HTMLInputElement>(`#${id}`)?.focus();
    };
    afterNextRender(focus, { injector: this.injector });
  }

  private askPassword(): void {
    this.step.set('password');
    this.focusField('password');
  }

  onSubmit(): void {
    this.clearError();
    if (this.step() === 'identify') {
      this.identify();
    } else {
      this.signIn();
    }
  }

  private identify(): void {
    const login = this.form.controls.login.value.trim();
    const kind = classifyLogin(login);
    if (kind === 'invalid') {
      this.errorMessage.set('Введите ИИН (12 цифр), телефон или email');
      this.wrong.set('login');
      this.focusField('login');
      return;
    }
    if (kind !== 'iin') {
      this.askPassword();
      return;
    }
    this.checkIin(login);
  }

  /** `prefilled`: the page itself asks, so it takes no focus and leaves no history step to come back to. */
  private checkIin(login: string, prefilled = false): void {
    this.isLoading.set(true);
    this.iinCheck = this.auth.iinStatus(login).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ registered }) => {
        this.isLoading.set(false);
        if (registered) {
          this.step.set('password');
          if (!prefilled) this.focusField('password');
          return;
        }
        this.router.navigate(['/auth/register'], {
          queryParams: { iin: login, ...(this.jk ? { jk: this.jk } : {}) },
          replaceUrl: prefilled,
        });
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.error || 'Сервер временно недоступен. Попробуйте позже.');
        if (!prefilled) this.focusField('login');
      },
    });
  }

  private signIn(): void {
    const { login, password } = this.form.getRawValue();
    if (password.length < 6) {
      this.errorMessage.set('Введите пароль (минимум 6 символов)');
      this.wrong.set('password');
      this.focusField('password');
      return;
    }

    this.isLoading.set(true);
    this.auth.login({ login: login.trim(), password }).subscribe({
      next: (user) => {
        this.isLoading.set(false);
        // Back to the page that asked for login (e.g. a link from a notification).
        const back = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), user.role);
        this.router.navigateByUrl(back ?? homeFor(user.role));
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.error || 'Неверный логин или пароль.');
        this.wrong.set(err.status === 401 ? 'both' : null);
        this.focusField('password');
      },
    });
  }
}
