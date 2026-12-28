import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/auth/auth.service';
import { Storage } from '../../../../../core/models/storage';
import { ClientStorageDetails } from './storage-details';

const unit = { id: 's1', number: 'Т-1', area: 4, floor: -1, entrance: 1, status: 'free' } as Storage;

function open(storage: Storage): { el: HTMLElement; http: HttpTestingController } {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 's1' }) } } },
      { provide: AuthService, useValue: { currentUser: signal({ jk_id: 'jk1', role: 'resident' }) } },
    ],
  });
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(ClientStorageDetails);
  http.expectOne((r) => r.url.endsWith('/storages/s1')).flush(storage);
  http.expectOne((r) => r.url.endsWith('/tariff')).flush({ amount: 1500 });
  fixture.detectChanges();
  return { el: fixture.nativeElement, http };
}

describe('the unit page of a resident', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the photo when there is one, without controls or the history', () => {
    const { el, http } = open({ ...unit, photo_version: 'v1' });
    http.expectOne((r) => r.url.endsWith('/storages/s1/photo')).flush(new Blob(['1']));
    expect(el.textContent).not.toContain('Заменить фото');
    expect(el.textContent).not.toContain('История аренды');
  });

  it('asks for nothing when there is no photo', () => {
    const { el } = open(unit);
    expect(el.querySelector('app-storage-photo')).toBeNull();
  });
});
