import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Storage, StorageHistoryItem } from '../../../../../core/models/storage';
import { StoragePhoto } from '../../../../../shared/components/storage-photo/storage-photo';
import { AdminStorageDetailsModal } from './storage_details_modal/storage_details_modal';
import { StorageHistory } from './storage_history/storage_history';
import { StoragePhotoEditor } from './storage_photo_editor/storage_photo_editor';

const unit = { id: 's1', number: 'Т-1', area: 4, floor: -1, entrance: 1, status: 'free' } as Storage;
const withPhoto: Storage = { ...unit, status: 'occupied', photo_version: 'v1' };

let fixture: ComponentFixture<unknown>;
let el: HTMLElement;
let http: HttpTestingController;
let urls: number;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  http = TestBed.inject(HttpTestingController);
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:photo-${++urls}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  el.remove();
  vi.restoreAllMocks();
});

async function settle(): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
}
async function open<T>(type: Type<T>, inputs: Record<string, unknown>): Promise<T> {
  const created = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs)) created.componentRef.setInput(name, value);
  fixture = created;
  el = created.nativeElement;
  document.body.append(el);
  await settle();
  return created.componentInstance;
}
const text = () => el.textContent!.replace(/\s+/g, ' ');
const button = (label: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(label))!;
const photoRequest = (method: string) => http.expectOne((r) => r.method === method && r.url.endsWith('/storages/s1/photo'));

describe('StoragePhoto', () => {
  it('loads the bytes itself, describes the photo and releases every object URL', async () => {
    await open(StoragePhoto, { storage: withPhoto });
    expect(el.querySelector('[role=status]')).not.toBeNull();
    photoRequest('GET').flush(new Blob(['1']));
    await settle();
    const img = el.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('blob:photo-1');
    expect(img.alt).toBe('Фото кладовки №Т-1');

    // Another object with the same photo is not a reason to load it again.
    fixture.componentRef.setInput('storage', { ...withPhoto });
    await settle();
    http.expectNone((r) => r.url.endsWith('/photo'));

    fixture.componentRef.setInput('storage', { ...withPhoto, photo_version: 'v2' });
    await settle();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo-1');
    photoRequest('GET').flush(new Blob(['2']));
    await settle();
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:photo-2');
  });

  it('offers to try again after a failure', async () => {
    await open(StoragePhoto, { storage: withPhoto });
    photoRequest('GET').flush(new Blob(), { status: 500, statusText: 'x' });
    await settle();
    expect(text()).toContain('Не удалось загрузить фото.');
    button('Повторить').click();
    await settle();
    photoRequest('GET').flush(new Blob(['1']));
    await settle();
    expect(el.querySelector('img')).not.toBeNull();
  });
});

describe('StoragePhotoEditor', () => {
  let changes: Storage[];
  async function openEditor(storage: Storage): Promise<void> {
    changes = [];
    const editor = await open(StoragePhotoEditor, { storage });
    editor.changed.subscribe((s) => changes.push(s));
  }
  async function choose(): Promise<void> {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'photo')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  }
  function browserOpensPhotos(): void {
    HTMLImageElement.prototype.decode = () => Promise.resolve();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['jpeg'], { type })));
  }

  it('adds a photo to a unit without one, asking the server for nothing before', async () => {
    browserOpensPhotos();
    await openEditor(unit);
    http.verify();
    expect(text()).toContain('Фото пока нет.');
    expect(button('Удалить фото')).toBeUndefined();

    await choose();
    expect(button('Сохраняем').getAttribute('aria-disabled')).toBe('true');
    const put = photoRequest('PUT');
    expect((put.request.body as Blob).type).toBe('image/jpeg');
    put.flush({ photo_version: 'v1' });
    await settle();
    expect(changes).toEqual([{ ...unit, photo_version: 'v1' }]);
    expect(el.querySelector('p[role=status]')!.textContent).toBe('Фото сохранено');
  });

  it('explains a format the browser cannot open and sends nothing', async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('HEIC'));
    await openEditor(unit);
    await choose();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('HEIC');
    expect(button('Добавить фото').getAttribute('aria-disabled')).toBe('false');
    http.verify();
  });

  it('shows the refusal of the server and keeps the old photo', async () => {
    browserOpensPhotos();
    await openEditor(withPhoto);
    photoRequest('GET').flush(new Blob(['1']));
    await choose();
    photoRequest('PUT').flush({ error: 'Фото слишком большое' }, { status: 413, statusText: 'x' });
    await settle();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Фото слишком большое');
    expect(el.querySelector('img')).not.toBeNull();
    expect(changes).toEqual([]);
  });

  it('removes the photo only after a confirmation', async () => {
    await openEditor(withPhoto);
    photoRequest('GET').flush(new Blob(['1']));
    await settle();
    button('Удалить фото').click();
    await settle();
    const dialog = el.querySelector('[role=dialog]')!;
    http.verify();

    // Escape closes the question, not the unit's card around it.
    const above = vi.fn();
    el.addEventListener('keydown', above);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(above).not.toHaveBeenCalled();
    expect(el.querySelector('[role=dialog]')).toBeNull();

    button('Удалить фото').click();
    await settle();
    [...el.querySelectorAll<HTMLButtonElement>('[role=dialog] button')][0].click();
    await settle();
    photoRequest('DELETE').flush({ message: 'ok' });
    await settle();
    expect(changes).toEqual([{ ...withPhoto, photo_version: undefined }]);
    expect(el.querySelector('[role=dialog]')).toBeNull();
  });
});

describe('StorageHistory', () => {
  const item: StorageHistoryItem = {
    rental_id: 'r1',
    user_name: 'Самат Уезжающий',
    user_phone: '+77009990006',
    owner_type: 'person',
    premises_kind: 'flat',
    premises_number: '71',
    starts_at: '2026-01-10T07:00:00Z',
    paid_until: '2099-03-10T07:00:00Z',
    outcome: 'active',
    ended_at: null,
  };
  async function show(list: StorageHistoryItem[]): Promise<string> {
    await open(StorageHistory, { storageId: 's1' });
    expect(el.querySelector('[role=status]')).not.toBeNull();
    http.expectOne((r) => r.url.endsWith('/storages/s1/history')).flush(list);
    await settle();
    return text();
  }

  it('shows each tenant with contacts, dates and how it ended', async () => {
    const t = await show([
      item,
      { ...item, rental_id: 'r2', user_name: 'Марат', outcome: 'released_for_debt', paid_until: '2026-02-10T07:00:00Z', ended_at: '2026-04-20T07:00:00Z' },
    ]);
    for (const part of ['Самат Уезжающий', 'Кв. 71', '+7 700 999 00 06', '10.01.2026', 'Арендует сейчас', 'Расторгнута за долг', '10.02.2026', '20.04.2026'])
      expect(t).toContain(part);
    expect(el.querySelector('a')!.getAttribute('href')).toBe('tel:+77009990006');
  });

  it('does not invent a reason or a date that is not recorded', async () => {
    const t = await show([{ ...item, outcome: 'ended' }, { ...item, rental_id: 'r2', outcome: 'cancelled' }]);
    expect(t).toContain('Завершена, причина не записана');
    expect(t).toContain('Отменена ОСИ');
    expect(t.match(/дата не записана/g)).toHaveLength(2);
  });

  it('names an overdue tenant, and shows one date when the end moved the paid period', async () => {
    const t = await show([
      { ...item, paid_until: '2026-02-10T07:00:00Z' },
      { ...item, rental_id: 'r2', outcome: 'handed_over', paid_until: '2026-01-20T07:00:00Z', ended_at: '2026-01-20T07:00:00Z' },
    ]);
    expect(t).toContain('есть просрочка');
    expect(t).toContain('Передана новому арендатору');
    expect(t.match(/20\.01\.2026/g)).toHaveLength(1);
  });

  it('says that nobody rented the unit, and offers a retry after a failure', async () => {
    expect(await show([])).toContain('ещё никто не арендовал');
    el.remove();
    await open(StorageHistory, { storageId: 's1' });
    http.expectOne((r) => r.url.endsWith('/history')).flush({}, { status: 500, statusText: 'x' });
    await settle();
    expect(text()).toContain('Не удалось загрузить историю аренды.');
    button('Повторить').click();
    await settle();
    http.expectOne((r) => r.url.endsWith('/history')).flush([]);
  });
});

describe('the unit card of the ОСИ', () => {
  it('has the photo and the history for a free unit, and waits for a running upload', async () => {
    const card = await open(AdminStorageDetailsModal, { storage: unit });
    expect(text()).toContain('Фото пока нет.');
    expect(text()).toContain('История аренды');
    const closed = vi.fn();
    card.closed.subscribe(closed);
    const editor = card['photoEditor']()!;
    editor.busy.set(true);
    card.close();
    card.startEdit();
    expect(closed).not.toHaveBeenCalled();
    expect(card.editing()).toBe(false);
    editor.busy.set(false);
    card.close();
    expect(closed).toHaveBeenCalled();
  });
});
