import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { switchMap } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { Logo } from '../../components/logo/logo';
import { AuthService } from '../../../core/auth/auth.service';
import { OwnerType, RegisterPayload } from '../../../core/auth/auth.models';
import { passwordsProblem } from '../../../core/utils/login-input';
import { normalizePhone, phoneProblem } from '../../../core/utils/phone';
import { ownerProblem } from '../../../core/utils/resident-display';
import { LegalService } from '../../../core/services/legal';
import { ConsentCheckbox } from '../../components/consent-checkbox/consent-checkbox';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink, ConsentCheckbox, Logo],
  templateUrl: './register.html',
})
export class Register {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private authService = inject(AuthService);

  // Form fields
  fullName = signal('');
  phone = signal('');
  password = signal('');
  passwordRepeat = signal('');
  showPassword = signal(false);
  acceptedRules = signal(false);

  // Only owners may rent: the server asks egov which premises the ИИН (or the
  // company's БИН) owns and finds the ЖК from it — nothing to type here.
  ownerType = signal<OwnerType>('person');
  companyBin = signal('');
  companyName = signal('');
  iin = signal(this.route.snapshot.queryParamMap.get('iin') ?? '');
  /** IIN came from the login screen — don't let it be edited here. */
  iinLocked = /^\d{12}$/.test(this.iin());

  // State
  loading = signal(false);
  errorMessage = signal('');
  /** The field the message is about. */
  wrong = signal('');

  /** The error sits next to the submit button; bring it into view on a phone. */
  private errorBox = viewChild<ElementRef<HTMLElement>>('errorBox');
  private revealError = effect(() => {
    const el = this.errorBox()?.nativeElement;
    if (!this.errorMessage() || !el) return;
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  });

  /** Version of the agreement shown in the checkbox — sent as proof of consent. */
  /** Asked for at submit (cached), so a slow connection can't send an empty version. */
  private termsVersion = inject(LegalService).version('resident_terms');

  // ЖК ID из query параметров (например, /auth/register?jk=UUID)
  jkId = signal(this.route.snapshot.queryParamMap.get('jk') ?? '');

  setOwnerType(t: OwnerType): void {
    this.ownerType.set(t);
  }

  private owner() {
    const company = this.ownerType() === 'company';
    return {
      owner_type: this.ownerType(),
      company_bin: company ? this.companyBin().trim() : undefined,
      company_name: company ? this.companyName().trim() : undefined,
    };
  }

  register(): void {
    this.wrong.set('');
    if (!this.fullName().trim()) {
      this.errorMessage.set('Заполните ФИО');
      this.wrong.set('fullName');
      return;
    }

    const phoneIssue = phoneProblem(this.phone());
    if (phoneIssue) {
      this.errorMessage.set(phoneIssue);
      this.wrong.set('phone');
      return;
    }

    const pwProblem = passwordsProblem(this.password(), this.passwordRepeat());
    if (pwProblem) {
      this.errorMessage.set(pwProblem);
      this.wrong.set(this.password() && /совпада/.test(pwProblem) ? 'passwordRepeat' : 'password');
      return;
    }

    if (!/^\d{12}$/.test(this.iin())) {
      this.errorMessage.set('ИИН должен содержать 12 цифр');
      this.wrong.set('iin');
      return;
    }

    const owner = this.owner();
    const problem = ownerProblem(owner);
    if (problem) {
      this.errorMessage.set(problem);
      this.wrong.set(/БИН/.test(problem) ? 'companyBin' : 'companyName');
      return;
    }

    if (!this.acceptedRules()) {
      this.errorMessage.set('Необходимо принять Пользовательское соглашение');
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');

    const payload: Omit<RegisterPayload, 'accepted_terms_version'> = {
      full_name: this.fullName().trim(),
      phone: normalizePhone(this.phone()) ?? this.phone(),
      password: this.password(),
      jk_id: this.jkId() || undefined,
      iin: this.iin(),
      ...owner,
    };

    this.termsVersion
      .pipe(
        switchMap((version) =>
          this.authService.register({ ...payload, accepted_terms_version: version }),
        ),
      )
      .subscribe({
        next: () => {
          this.loading.set(false);
          // egov confirmed the ownership — the account is active right away.
          this.router.navigate(['/app']);
        },
        error: (err) => {
          this.loading.set(false);
          if (err.status === 409 && /ИИН/.test(err.error?.error ?? '')) {
            // Already registered → back to login with the IIN filled in.
            this.router.navigate(['/login'], { queryParams: { login: this.iin() } });
            return;
          }
          this.errorMessage.set(err.error?.error || 'Ошибка регистрации. Попробуйте позже.');
        },
      });
  }
}
