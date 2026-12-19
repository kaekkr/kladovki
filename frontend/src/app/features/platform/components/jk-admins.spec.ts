import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PlatformAdmin } from '../../../core/models/platform';
import { PlatformService } from '../../../core/services/platform';
import { JKAdmins } from './jk-admins';

const admin = {
  id: 'a1',
  full_name: 'Тест ОСИ',
  email: 'osi@example.kz',
  phone: '+77000000000',
  must_change_password: false,
} as PlatformAdmin;

const setup = () => {
  const resetAdminPassword = vi.fn(() => of({ temporary_password: 'temp-123' }));
  TestBed.configureTestingModule({
    providers: [{ provide: PlatformService, useValue: { resetAdminPassword } }],
  });
  const fixture = TestBed.createComponent(JKAdmins);
  fixture.componentRef.setInput('jkId', 'jk1');
  fixture.componentRef.setInput('admins', [admin]);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const press = (text: string, root: ParentNode = el) => {
    const button = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    button!.click();
    fixture.detectChanges();
  };
  return { el, press, resetAdminPassword };
};

describe('JKAdmins password reset', () => {
  it('asks first and does nothing on «Отмена»', () => {
    const { el, press, resetAdminPassword } = setup();
    press('Сбросить пароль');
    expect(el.querySelector('[role=dialog]')?.textContent).toContain('Тест ОСИ');
    press('Отмена');
    expect(el.querySelector('[role=dialog]')).toBeNull();
    expect(resetAdminPassword).not.toHaveBeenCalled();
  });

  it('resets once after confirmation and shows the new password', () => {
    const { el, press, resetAdminPassword } = setup();
    press('Сбросить пароль');
    press('Сбросить пароль', el.querySelector('[role=dialog]')!);
    expect(resetAdminPassword).toHaveBeenCalledExactlyOnceWith('a1');
    expect(el.querySelector('input[readonly]')).toHaveProperty('value', 'temp-123');
  });
});
