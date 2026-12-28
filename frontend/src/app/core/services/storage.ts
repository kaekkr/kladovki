import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

// import { environment } from '../../../environments/environment';
import { environment } from '../../../environments/environment';
import { Storage, StorageHistoryItem } from '../models/storage';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private http = inject(HttpClient);
  private baseUrl = environment.apiUrl;

  create(payload: {
    jk_id: string;
    number: string;
    area: number;
    floor: number;
    entrance: number;
  }) {
    return this.http.post<Storage>(`${this.baseUrl}/storages`, payload);
  }

  listByJK(jkId: string) {
    return this.http.get<Storage[]>(`${this.baseUrl}/storages/jk/${jkId}`);
  }

  getById(id: string) {
    return this.http.get<Storage>(`${this.baseUrl}/storages/${id}`);
  }

  update(
    id: string,
    data: {
      number: string;
      area: number;
      floor: number;
      entrance: number;
    },
  ) {
    return this.http.put<Storage>(`${this.baseUrl}/storages/${id}`, data);
  }

  setTransfer(id: string, iin: string) {
    return this.http.patch<{ message: string }>(`${this.baseUrl}/storages/${id}/transfer`, { iin });
  }

  delete(id: string) {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/storages/${id}`);
  }

  /** ОСИ: who rented the unit, the newest rental first. */
  history(id: string) {
    return this.http.get<StorageHistoryItem[]>(`${this.baseUrl}/storages/${id}/history`);
  }

  photo(id: string) {
    return this.http.get(`${this.baseUrl}/storages/${id}/photo`, { responseType: 'blob' });
  }

  /** `photo` is what `shrinkPhoto` returned. */
  setPhoto(id: string, photo: Blob) {
    return this.http.put<{ photo_version: string }>(`${this.baseUrl}/storages/${id}/photo`, photo);
  }

  deletePhoto(id: string) {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/storages/${id}/photo`);
  }
}
