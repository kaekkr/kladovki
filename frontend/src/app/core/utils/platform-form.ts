import { AccountForm, JKForm } from '../models/platform';
import { FieldProblem } from './field-problem';

/**
 * Client-side checks for the super-admin forms. They mirror the server
 * (internal/service/platform_validate.go) only to give instant feedback;
 * the server validates again and is the source of truth.
 */

const COMPLEX_CADASTRAL = /^\d+(?::\d+){3,}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same as cadastral.Normalize on the server: no spaces, no trailing ":", upper case. */
export function normalizeCadastral(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/:+$/, '').toUpperCase();
}

export function jkFormProblem(form: JKForm): FieldProblem<keyof JKForm> | null {
  const cadastral = normalizeCadastral(form.cadastral_number);
  if (!form.name.trim()) return { field: 'name', message: 'Укажите название ЖК.' };
  if (!form.address.trim()) return { field: 'address', message: 'Укажите адрес ЖК.' };
  if (cadastral && !COMPLEX_CADASTRAL.test(cadastral)) {
    return { field: 'cadastral_number', message: 'Кадастровый номер ЖК должен быть вида 21:319:021:848:8.' };
  }
  return null;
}

export function accountFormProblem(form: AccountForm): FieldProblem<keyof AccountForm> | null {
  if (!form.full_name.trim()) return { field: 'full_name', message: 'Укажите ФИО администратора ОСИ.' };
  if (!EMAIL.test(form.email.trim())) return { field: 'email', message: 'Укажите корректный email.' };
  if (!form.phone.trim()) return { field: 'phone', message: 'Укажите номер телефона.' };
  return null;
}

export function validateJKForm(form: JKForm): string | null {
  return jkFormProblem(form)?.message ?? null;
}

export function validateAccountForm(form: AccountForm): string | null {
  return accountFormProblem(form)?.message ?? null;
}

const SERVER_FIELDS: readonly (readonly [RegExp, keyof JKForm | keyof AccountForm])[] = [
  [/кадастров/i, 'cadastral_number'],
  [/^(Укажите название|Название) ЖК/, 'name'],
  [/^(Укажите адрес|Адрес) ЖК/, 'address'],
  [/ФИО/, 'full_name'],
  [/email/i, 'email'],
  [/номер телефона/, 'phone'],
];

/** Finds the field a server message is about; the texts come from platform_validate.go and service/auth.go. */
export function serverProblem(message: string): FieldProblem<keyof JKForm | keyof AccountForm> {
  return { field: SERVER_FIELDS.find(([text]) => text.test(message))?.[1] ?? null, message };
}

interface HttpErrorLike {
  status?: number;
  error?: unknown;
}

/** The Russian message to show for a failed request. */
export function apiErrorText(err: HttpErrorLike | null | undefined, fallback: string): string {
  const body = err?.error as { error?: unknown } | null | undefined;
  if (body && typeof body === 'object' && typeof body.error === 'string' && body.error) {
    return body.error;
  }
  if (err?.status === 0) return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
  return fallback;
}
