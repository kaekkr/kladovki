import { Component, inject, input, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';

import { StorageService } from '../../../../../core/services/storage';

/**
 * Name a successor (e.g. the buyer of the flat) by ИИН, agreement п. 6.2.
 * They may book this storage within 14 days after the current rental ends.
 * Any rule the server enforces (own ИИН, open debt…) comes back as its message.
 */
@Component({
  selector: 'app-transfer-successor',
  standalone: true,
  imports: [DatePipe],
  template: `
    <section class="card card-pad grid gap-4">
      <div>
        <h2 class="section-title">Передать кладовку новому владельцу</h2>
        <p class="mt-1">
          Например, при продаже квартиры. Укажите ИИН нового собственника — после окончания вашей аренды он сможет
          оформить её в течение 14 дней. ОСИ получит уведомление.
        </p>
      </div>

      @if (currentIIN()) {
        <div class="note">
          <p>Новый владелец указан: ИИН <b class="num">{{ currentIIN() }}</b></p>
          @if (until()) {
            <p>Может оформить аренду до {{ until() | date: 'd MMMM y' }}</p>
          }
        </div>
      }

      <div class="field">
        <label for="successor-iin" class="field-label">ИИН нового владельца</label>
        <div class="flex flex-wrap gap-2.5">
          <input
            id="successor-iin"
            type="text"
            inputmode="numeric"
            maxlength="12"
            placeholder="12 цифр"
            [value]="iin()"
            (input)="iin.set($any($event.target).value)"
            [attr.aria-invalid]="!!error()"
            class="input num flex-1 basis-44"
          />
          <button type="button" (click)="save()" [disabled]="saving()" class="btn btn-outline">
            {{ saving() ? 'Сохранение…' : currentIIN() ? 'Изменить' : 'Указать' }}
          </button>
        </div>
      </div>
      @if (error()) {
        <p role="alert" class="field-error">{{ error() }}</p>
      }
      @if (message()) {
        <p role="status" class="note">{{ message() }}</p>
      }
    </section>
  `,
})
export class TransferSuccessor implements OnInit {
  private storages = inject(StorageService);

  storageId = input.required<string>();

  iin = signal('');
  currentIIN = signal('');
  until = signal<string | null>(null);
  saving = signal(false);
  error = signal<string | null>(null);
  message = signal<string | null>(null);

  ngOnInit(): void {
    this.loadCurrent();
  }

  private loadCurrent(): void {
    this.storages.getById(this.storageId()).subscribe({
      next: (s) => {
        this.currentIIN.set(s.transfer_to_iin ?? '');
        this.until.set(s.transfer_until ?? null);
      },
      // Showing the form still works without the current successor.
      error: () => this.currentIIN.set(''),
    });
  }

  save(): void {
    const iin = this.iin().trim();
    if (!/^\d{12}$/.test(iin)) {
      this.error.set('ИИН должен содержать 12 цифр');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    this.storages.setTransfer(this.storageId(), iin).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.iin.set('');
        this.message.set(res?.message || 'Новый владелец указан');
        this.loadCurrent();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.error || 'Не удалось указать нового владельца');
      },
    });
  }
}
