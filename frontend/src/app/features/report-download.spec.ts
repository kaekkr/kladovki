import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../core/auth/auth.service';
import { AdminCharges } from './admin/pages/charges/charges';
import { AdminDebts } from './admin/pages/debts/debts';
import { AdminPayments } from './admin/pages/payments/payments';
import { AdminStorages } from './admin/pages/storages/storages';
import { ClientPayments } from './client/pages/payments/payments';

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: vi.fn() },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));

const share = vi.mocked(Share.share);
const FAILED = 'Не удалось скачать отчёт';

describe('report buttons in the app', () => {
  beforeEach(() => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/report.csv' });
    share.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: signal({ id: 'u1', jk_id: 'jk1' }) } },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['платежи ОСИ', AdminPayments],
    ['задолженности', AdminDebts],
    ['начисления', AdminCharges],
    ['кладовые', AdminStorages],
    ['платежи жителя', ClientPayments],
  ])('%s: a failure is shown, a closed share sheet is not', async (_, page) => {
    const fixture = TestBed.createComponent<InstanceType<typeof page>>(page as never);
    const http = TestBed.inject(HttpTestingController);
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    const download = async () => {
      const shares = share.mock.calls.length;
      void fixture.componentInstance.downloadReport();
      expect(fixture.componentInstance.downloading()).toBe(true);
      http.match((r) => r.url.endsWith('.csv')).forEach((r) => r.flush(new Blob(['\uFEFFДата'])));
      await vi.waitFor(() => expect(share.mock.calls.length).toBe(shares + 1));
      await vi.waitFor(() => expect(fixture.componentInstance.downloading()).toBe(false));
      fixture.detectChanges();
    };

    share.mockRejectedValueOnce(new Error('No app'));
    await download();
    expect(text()).toContain(FAILED);

    share.mockRejectedValueOnce(new Error('Share canceled'));
    await download();
    expect(text()).not.toContain(FAILED);
  });
});
