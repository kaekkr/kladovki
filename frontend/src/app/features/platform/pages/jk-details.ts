import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { JKForm, PlatformAdmin, PlatformJK } from '../../../core/models/platform';
import { PlatformService } from '../../../core/services/platform';
import { apiErrorText, validateJKForm } from '../../../core/utils/platform-form';
import { LoadError } from '../../../shared/components/load-error/load-error';
import { JKAdmins } from '../components/jk-admins';
import { JKFields } from '../components/jk-fields';

const toForm = (jk: PlatformJK): JKForm => ({
  name: jk.name,
  address: jk.address,
  cadastral_number: jk.cadastral_number,
});

/** One ЖК: edit its details and manage its ОСИ accounts. */
@Component({
  selector: 'app-platform-jk-details',
  standalone: true,
  imports: [RouterLink, LoadError, JKFields, JKAdmins],
  template: `
    <div class="grid max-w-3xl gap-5">
      <div>
        <a routerLink="/platform" class="text-link">
          <i class="fas fa-arrow-left" aria-hidden="true"></i>
          Все ЖК
        </a>
        @if (jk(); as current) {
          <h1 class="page-title mt-1 break-words">{{ current.name }}</h1>
          <p class="mt-1 text-brand-muted">
            Кладовок: {{ current.storages_count }} · ОСИ: {{ current.admins_count }} · Жителей:
            {{ current.residents_count }}
          </p>
        }
      </div>

      @if (loading()) {
        <div class="skeleton h-40" role="status" aria-label="Загрузка"></div>
        <div class="skeleton h-32"></div>
      } @else if (loadError(); as message) {
        <app-load-error [message]="message" (retry)="load()" />
      } @else if (jk(); as current) {
        <form class="card card-pad grid gap-4" (submit)="$event.preventDefault(); save()" novalidate>
          <h2 class="section-title">Данные ЖК</h2>
          <app-jk-fields [(form)]="form" />
          @if (saveError()) {
            <p class="note note-danger font-bold" role="alert">{{ saveError() }}</p>
          }
          @if (saved()) {
            <p class="note" role="status">Сохранено</p>
          }
          <button type="submit" [disabled]="saving()" class="btn btn-primary justify-self-stretch sm:justify-self-start">
            {{ saving() ? 'Сохраняем…' : 'Сохранить' }}
          </button>
        </form>

        <app-jk-admins [jkId]="current.id" [admins]="admins()" (changed)="reloadAdmins()" />
      }
    </div>
  `,
})
export class PlatformJKDetails implements OnInit {
  private platform = inject(PlatformService);

  private route = inject(ActivatedRoute);

  /** The ЖК id from /platform/jks/:id. */
  private id = (): string => this.route.snapshot.paramMap.get('id') ?? '';

  jk = signal<PlatformJK | null>(null);
  admins = signal<PlatformAdmin[]>([]);
  form = signal<JKForm>({ name: '', address: '', cadastral_number: '' });
  loading = signal(true);
  loadError = signal<string | null>(null);
  saving = signal(false);
  saveError = signal<string | null>(null);
  saved = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    forkJoin({
      jk: this.platform.getJK(this.id()),
      admins: this.platform.listAdmins(this.id()),
    }).subscribe({
      next: ({ jk, admins }) => {
        this.jk.set(jk);
        this.form.set(toForm(jk));
        this.admins.set(admins);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(apiErrorText(err, 'Не удалось загрузить ЖК.'));
        this.loading.set(false);
      },
    });
  }

  save(): void {
    const problem = validateJKForm(this.form());
    this.saved.set(false);
    if (problem) {
      this.saveError.set(problem);
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.platform.updateJK(this.id(), this.form()).subscribe({
      next: (jk) => {
        this.jk.set(jk);
        this.form.set(toForm(jk));
        this.saving.set(false);
        this.saved.set(true);
      },
      error: (err) => {
        this.saving.set(false);
        this.saveError.set(apiErrorText(err, 'Не удалось сохранить ЖК.'));
      },
    });
  }

  reloadAdmins(): void {
    forkJoin({
      jk: this.platform.getJK(this.id()),
      admins: this.platform.listAdmins(this.id()),
    }).subscribe({
      next: ({ jk, admins }) => {
        this.jk.set({ ...jk });
        this.admins.set(admins);
      },
      error: () => this.saveError.set('Список администраторов мог устареть — обновите страницу.'),
    });
  }
}
