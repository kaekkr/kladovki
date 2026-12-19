import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminSettings,
  JKSettings,
  RentalSettings,
  TariffHistoryEntry,
  TariffSettings,
} from '../models/settings';

// Интерфейс для ответа предварительного расчёта перерасчета
export interface TariffPreviewResponse {
  affected_count: number;
  total_difference: number;
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private http = inject(HttpClient);
  private baseUrl = environment.apiUrl;

  /**
   * Everything for the settings form. A failed part fails the whole load: a
   * made-up name or tariff in the form would be saved over the real one.
   */
  load(jkId: string): Observable<AdminSettings> {
    return forkJoin({
      jk: this.getJK(jkId),
      tariff: this.getTariff(jkId),
      rental: this.getRentalSettings(jkId),
    });
  }

  getJK(jkId: string): Observable<JKSettings> {
    return this.http.get<JKSettings>(`${this.baseUrl}/jks/${jkId}`);
  }

  getTariff(jkId: string): Observable<TariffSettings> {
    return this.http
      .get<{ amount: number }>(`${this.baseUrl}/jks/${jkId}/tariff`)
      .pipe(map((t) => ({ jk_id: jkId, amount: t.amount ?? 0 })));
  }

  /** Log of tariff changes, newest first. */
  tariffHistory(jkId: string): Observable<TariffHistoryEntry[]> {
    return this.http.get<TariffHistoryEntry[]>(`${this.baseUrl}/jks/${jkId}/tariff/history`);
  }

  getRentalSettings(jkId: string): Observable<RentalSettings> {
    return this.http.get<RentalSettings>(`${this.baseUrl}/jks/${jkId}/rental-settings`);
  }

  /** Предварительный расчет при уменьшении тарифа (Preview) */
  /** Предварительный расчет при уменьшении тарифа (Preview через GET) */
  previewTariffReduction(jkId: string, newAmount: number): Observable<TariffPreviewResponse> {
    return this.http.get<TariffPreviewResponse>(`${this.baseUrl}/jks/${jkId}/tariff/preview`, {
      params: { amount: newAmount.toString() },
    });
  }

  /** Returns how many tenants were asked to choose extend/refund (tariff decrease). */
  saveTariff(jkId: string, amount: number): Observable<{ recalc_requests: number }> {
    return this.http.put<{ recalc_requests: number }>(`${this.baseUrl}/jks/${jkId}/tariff`, {
      amount,
    });
  }

  /** Name, address and cadastral number of the ОСИ's own ЖК. */
  saveJK(
    jkId: string,
    jk: { name: string; address: string; cadastral_number: string },
  ): Observable<JKSettings> {
    return this.http.put<JKSettings>(`${this.baseUrl}/jks/${jkId}`, jk);
  }

  /** Lock duration: 1–60 minutes (validated on the server). */
  saveRentalSettings(jkId: string, settings: RentalSettings): Observable<RentalSettings> {
    return this.http.put<RentalSettings>(`${this.baseUrl}/jks/${jkId}/rental-settings`, settings);
  }
}
