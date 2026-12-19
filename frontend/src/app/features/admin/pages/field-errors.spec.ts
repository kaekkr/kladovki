import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { Rental } from '../../../core/models/rental';
import { Storage } from '../../../core/models/storage';
import { ChangePassword } from '../../../shared/components/change-password/change-password';
import { JKAdmins } from '../../platform/components/jk-admins';
import { PlatformJKCreate } from '../../platform/pages/jk-create';
import { PlatformJKDetails } from '../../platform/pages/jk-details';
import { AdminRentalDetails } from './rentals/components/rental_details/rental_details';
import { AdminSettingsPage } from './settings/settings';
import { AdminStorageCreateModal } from './storages/components/storage_create_modal/storage_create_modal';
import { AdminStorageDetailsModal } from './storages/components/storage_details_modal/storage_details_modal';

describe('form errors belong to their field', () => {
  let fixture: ComponentFixture<unknown>;
  let el: HTMLElement;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ jk_id: 'jk1', role: 'admin' }),
            changePassword: () => throwError(() => ({ error: { error: 'Текущий пароль указан неверно.' } })),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => el.remove());

  async function open<T>(type: Type<T>, inputs: Record<string, unknown> = {}): Promise<T> {
    const created = TestBed.createComponent(type);
    for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
    fixture = created;
    el = created.nativeElement;
    document.body.append(el);
    await settle();
    return created.componentInstance;
  }
  async function settle(): Promise<void> {
    // Not whenStable(): it would wait for requests that the test answers later.
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const inputFor = (label: string) =>
    [...el.querySelectorAll<HTMLLabelElement>('label')].find((l) => l.textContent!.trim().startsWith(label))!
      .control as HTMLInputElement;
  async function type(label: string, value: string): Promise<void> {
    const input = inputFor(label);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }
  async function press(text: string): Promise<void> {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click();
    await settle();
  }

  /** Exactly one field is invalid, focused, and described by the message; the name stays clean. */
  function expectProblem(label: string, text: string): void {
    const invalid = [...el.querySelectorAll('[aria-invalid="true"]')];
    const input = inputFor(label);
    expect(invalid).toEqual([input]);
    expect(document.activeElement).toBe(input);
    const described = input
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)!.textContent)
      .join(' ');
    expect(described).toContain(text);
    expect(input.labels![0].textContent).not.toContain(text);
    expect([...el.querySelectorAll('[role=alert]')].filter((a) => a.textContent!.includes(text))).toHaveLength(1);
  }
  function expectFormProblem(text: string): void {
    expect(el.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(text);
  }

  it('new storage room: every field and the taken number', async () => {
    await open(AdminStorageCreateModal);
    await press('Создать');
    expectProblem('Номер', 'Введите номер');
    await type('Номер', 'Т-1');
    await press('Создать');
    expectProblem('Площадь', 'Площадь: от');
    await type('Площадь', '4');
    await press('Создать');
    expectProblem('Этаж', 'Этаж: целое');
    await type('Этаж', '-1');
    await press('Создать');
    expectProblem('Подъезд', 'Подъезд: целое');
    await type('Подъезд', '1');
    await press('Создать');
    expect(el.querySelector('[aria-invalid="true"]')).toBeNull();
    fixture.componentRef.setInput('serverError', 'Кладовка с таким номером уже есть в этом ЖК');
    await settle();
    expectProblem('Номер', 'уже есть');
    fixture.componentRef.setInput('serverError', 'Нет связи с сервером');
    await settle();
    expectFormProblem('Нет связи');
  });

  it('storage room editing', async () => {
    const storage = { id: 's1', number: 'Т-1', area: 4, floor: -1, entrance: 1, status: 'free' } as Storage;
    await open(AdminStorageDetailsModal, { storage });
    await press('Редактировать');
    await type('Площадь', '0');
    await press('Сохранить');
    expectProblem('Площадь', 'Площадь: от');
  });

  it('termination act: reason, then costs', async () => {
    const day = 86400000;
    const rental = {
      id: 'r1',
      status: 'active',
      storage_number: 'Т-4',
      starts_at: new Date(Date.now() - 90 * day).toISOString(),
      ends_at: new Date(Date.now() - 70 * day).toISOString(),
      price_per_month: 9000,
      months: 1,
    } as unknown as Rental;
    const card = await open(AdminRentalDetails, { rental });
    card.releaseFormOpen.set(true);
    await settle();
    await press('Расторгнуть');
    expectProblem('Причина', 'Укажите причину');
    await type('Причина', 'Долг');
    await type('Расходы', '-5');
    await press('Расторгнуть');
    expectProblem('Расходы', 'не могут быть отрицательными');
  });

  describe('settings', () => {
    const jk = '/jks/jk1';
    const refuse = (url: string, error: string, status = 400) =>
      http.expectOne((r) => r.method === 'PUT' && r.url.endsWith(url)).flush({ error }, { status, statusText: 'x' });

    beforeEach(async () => {
      const page = await open(AdminSettingsPage);
      page.loading.set(false);
      page.error.set(false);
      page.jkName.set('ЖК');
      page.jkAddress.set('Адрес');
      page.tariffAmount.set(1500);
      page.initialTariffAmount.set(1500);
      await settle();
    });

    it('name, address and cadastral number before saving', async () => {
      await type('Название', '');
      await press('Сохранить');
      expectProblem('Название', 'Укажите название');
      await type('Название', 'ЖК');
      await type('Адрес', '');
      await press('Сохранить');
      expectProblem('Адрес', 'Укажите адрес');
      await type('Адрес', 'Адрес');
      await type('Кадастровый', 'abc');
      await press('Сохранить');
      expectProblem('Кадастровый', 'должен быть вида');
    });

    it('refusals of the server', async () => {
      await press('Сохранить');
      refuse(jk, 'Кадастровый номер ЖК нельзя изменить: в ЖК уже есть жители.', 409);
      await settle();
      expectProblem('Кадастровый', 'нельзя изменить');

      await press('Сохранить');
      http.expectOne((r) => r.method === 'PUT' && r.url.endsWith(jk)).flush({});
      refuse(`${jk}/tariff`, 'x');
      await settle();
      expectProblem('Тариф', 'Не удалось сохранить тариф');

      await press('Сохранить');
      http.expectOne((r) => r.method === 'PUT' && r.url.endsWith(jk)).flush({});
      http.expectOne((r) => r.method === 'PUT' && r.url.endsWith(`${jk}/tariff`)).flush({ recalc_requests: 0 });
      refuse(`${jk}/rental-settings`, 'Время брони: от 1 до 60 минут');
      await settle();
      expectProblem('Время блокировки', 'от 1 до 60');

      await press('Сохранить');
      refuse(jk, 'Внутренняя ошибка', 500);
      await settle();
      expectFormProblem('Внутренняя ошибка');
    });
  });

  it('own password: each field, also by the server answer', async () => {
    await open(ChangePassword);
    await press('Сохранить пароль');
    expectProblem('Текущий пароль', 'Введите текущий');
    await type('Текущий пароль', 'old-pass');
    await type('Новый пароль', '123');
    await press('Сохранить пароль');
    expectProblem('Новый пароль', '6');
    await type('Новый пароль', '1234567');
    await type('Повторите', '7654321');
    await press('Сохранить пароль');
    expectProblem('Повторите', 'не совпадают');
    await type('Повторите', '1234567');
    await press('Сохранить пароль');
    expectProblem('Текущий пароль', 'указан неверно');
  });

  it('platform: new ЖК with its ОСИ account', async () => {
    await open(PlatformJKCreate);
    const submit = 'Создать ЖК и учётную запись ОСИ';
    await press(submit);
    expectProblem('Название ЖК', 'Укажите название');
    await type('Название ЖК', 'ЖК');
    await type('Адрес', 'Адрес');
    await press(submit);
    expectProblem('ФИО', 'Укажите ФИО');
    await type('ФИО', 'Тест');
    await type('Email', 'нет');
    await press(submit);
    expectProblem('Email', 'корректный email');
    await type('Email', 'osi@example.kz');
    await press(submit);
    expectProblem('Телефон', 'номер телефона');
    await type('Телефон', '+77000000000');
    await press(submit);
    http.expectOne((r) => r.method === 'POST').flush({ error: 'Этот email уже используется.' }, { status: 409, statusText: 'x' });
    await settle();
    expectProblem('Email', 'уже используется');
  });

  it('platform: ЖК details and one more ОСИ account', async () => {
    const page = await open(PlatformJKDetails);
    page.loading.set(false);
    page.jk.set({ id: 'jk1', name: 'ЖК', address: 'А', cadastral_number: '' } as never);
    await settle();
    await press('Сохранить');
    expectProblem('Название ЖК', 'Укажите название');
    el.remove();

    await open(JKAdmins, { jkId: 'jk1', admins: [] });
    await press('Добавить ОСИ');
    await press('Создать учётную запись');
    expectProblem('ФИО', 'Укажите ФИО');
  });
});
