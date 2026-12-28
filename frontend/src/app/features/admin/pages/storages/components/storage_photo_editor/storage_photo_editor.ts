import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Storage } from '../../../../../../core/models/storage';
import { StorageService } from '../../../../../../core/services/storage';
import { PHOTO_UNREADABLE, shrinkPhoto } from '../../../../../../core/utils/photo';
import { ConfirmDialog } from '../../../../../../shared/components/confirm-dialog/confirm-dialog';
import { StoragePhoto } from '../../../../../../shared/components/storage-photo/storage-photo';

/** The unit's photo with «Добавить / Заменить / Удалить»; works for a rented unit too. */
@Component({
  selector: 'app-storage-photo-editor',
  standalone: true,
  imports: [ConfirmDialog, StoragePhoto],
  template: `
    <h3 class="mb-2 text-sm">Фото</h3>
    @if (storage().photo_version) {
      <app-storage-photo class="block" [storage]="storage()" />
    } @else {
      <p class="text-brand-muted">Фото пока нет.</p>
    }

    @if (error(); as message) {
      <p class="note note-danger mt-3 font-bold" role="alert">{{ message }}</p>
    }
    <p class="sr-only" role="status">{{ done() }}</p>

    <input #file type="file" accept="image/*" class="hidden" aria-label="Файл с фото кладовки" (change)="choose(file)" />
    <div class="mt-3 flex flex-wrap gap-2.5">
      <button type="button" class="btn btn-sm btn-outline" [attr.aria-disabled]="busy()" (click)="busy() || file.click()">
        {{ busy() ? 'Сохраняем…' : storage().photo_version ? 'Заменить фото' : 'Добавить фото' }}
      </button>
      @if (storage().photo_version) {
        <button type="button" class="btn btn-sm btn-danger" [disabled]="busy()" (click)="confirming.set(true)">
          Удалить фото
        </button>
      }
    </div>

    @if (confirming()) {
      <!-- Escape closes only this dialog, not the unit's card under it. -->
      <app-confirm-dialog
        title="Удалить фото?"
        confirmLabel="Удалить фото"
        [busy]="busy()"
        (keydown.escape)="$event.stopPropagation(); confirming.set(false)"
        (cancelled)="confirming.set(false)"
        (confirmed)="remove()"
      >
        Фото кладовки №{{ storage().number }} больше не увидят ни ОСИ, ни жители.
      </app-confirm-dialog>
    }
  `,
})
export class StoragePhotoEditor {
  private storages = inject(StorageService);
  private destroyRef = inject(DestroyRef);

  storage = input.required<Storage>();
  /** The unit with its new photo_version. */
  changed = output<Storage>();

  busy = signal(false);
  confirming = signal(false);
  error = signal<string | null>(null);
  done = signal('');

  async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file || this.busy()) return;
    this.start();
    let photo: Blob;
    try {
      photo = await shrinkPhoto(file);
    } catch {
      this.fail(PHOTO_UNREADABLE);
      return;
    }
    if (this.destroyRef.destroyed) return;
    this.storages
      .setPhoto(this.storage().id, photo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ photo_version }) => this.finish(photo_version, 'Фото сохранено'),
        error: (err) => this.fail(err?.error?.error || 'Не удалось сохранить фото. Попробуйте ещё раз.'),
      });
  }

  remove(): void {
    this.start();
    this.storages
      .deletePhoto(this.storage().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.finish(undefined, 'Фото удалено'),
        error: (err) => this.fail(err?.error?.error || 'Не удалось удалить фото. Попробуйте ещё раз.'),
      });
  }

  private start(): void {
    this.busy.set(true);
    this.error.set(null);
    this.done.set('');
  }

  private finish(photo_version: string | undefined, message: string): void {
    this.busy.set(false);
    this.confirming.set(false);
    this.done.set(message);
    this.changed.emit({ ...this.storage(), photo_version });
  }

  private fail(message: string): void {
    this.busy.set(false);
    this.confirming.set(false);
    this.error.set(message);
  }
}
