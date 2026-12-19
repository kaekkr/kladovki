import { Component, ElementRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LeadService } from '../../../../core/services/lead';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './contact.html',
  styleUrl: '../../landing.css',
})
export class Contact {
  private fb = inject(FormBuilder);
  private leadService = inject(LeadService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  loading = signal(false);
  success = signal(false);
  error = signal<string | null>(null);

  form = this.fb.nonNullable.group({
    full_name: ['', Validators.required],
    phone: ['', Validators.required],
    email: [''],
  });

  missing(field: 'full_name' | 'phone'): boolean {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // The field's own error is read out together with it.
      this.host.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.success.set(false);

    this.leadService.submit(this.form.getRawValue()).subscribe({
      next: () => {
        this.success.set(true);
        this.form.reset();
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.error || 'Ошибка при отправке. Попробуйте позже.');
        this.loading.set(false);
      },
    });
  }
}
