import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable, switchMap } from 'rxjs';

import { Storage } from '../../../core/models/storage';
import { StorageService } from '../../../core/services/storage';
import { LoadError } from '../load-error/load-error';

/** An object URL that lives as long as the subscription. */
function objectUrl(blob: Blob): Observable<string> {
  return new Observable((subscriber) => {
    const url = URL.createObjectURL(blob);
    subscriber.next(url);
    return () => URL.revokeObjectURL(url);
  });
}

/** Photo of a unit. The Android app signs requests with a header, so a plain <img src> to the API would get 401. */
@Component({
  selector: 'app-storage-photo',
  standalone: true,
  imports: [LoadError],
  template: `
    @if (photo.isLoading()) {
      <div class="skeleton h-56" role="status" aria-label="Загрузка фото"></div>
    } @else if (photo.error()) {
      <app-load-error message="Не удалось загрузить фото." (retry)="photo.reload()" />
    } @else if (photo.value(); as url) {
      <img [src]="url" [alt]="'Фото кладовки №' + storage().number" class="mx-auto max-h-96 max-w-full rounded-lg" />
    }
  `,
})
export class StoragePhoto {
  private storages = inject(StorageService);

  storage = input.required<Pick<Storage, 'id' | 'number' | 'photo_version'>>();
  private id = computed(() => this.storage().id);
  private version = computed(() => this.storage().photo_version);

  photo = rxResource({
    params: () => ({ id: this.id(), version: this.version() }),
    stream: ({ params }) => this.storages.photo(params.id).pipe(switchMap(objectUrl)),
  });
}
