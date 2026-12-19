import { Component, EventEmitter, Output, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FocusTrap } from '../../../../../../shared/directives/focus-trap';
import { Storage } from '../../../../../../core/models/storage';
import { StorageField, storageFormProblem, storageServerProblem } from '../../../../../../core/utils/storage-form';
import { BackdropClose } from '../../../../../../shared/directives/backdrop-close';
import { FieldError } from '../../../../../../shared/components/field-error/field-error';
import { focusInvalidField } from '../../../../../../shared/components/field-error/focus-invalid';
import { FieldProblem, fieldMessage, formMessage } from '../../../../../../core/utils/field-problem';

@Component({
  selector: 'app-admin-storage-create-modal',
  standalone: true,
  imports: [FieldError, BackdropClose, FormsModule, FocusTrap],
  templateUrl: './storage_create_modal.html',
})
export class AdminStorageCreateModal {
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<Storage>();

  saving = input(false);
  serverError = input<string | null>(null);

  number = '';
  area: number | null = null;
  floor: number | null = null;
  entrance: number | null = null;

  private invalid = signal<FieldProblem<StorageField> | null>(null);
  problem = computed(() => this.invalid() ?? storageServerProblem(this.serverError()));
  formMessage = formMessage;

  constructor() {
    focusInvalidField(this.problem);
  }

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }

  submit(): void {
    this.invalid.set(null);

    const problem = storageFormProblem({
      number: this.number,
      area: this.area,
      floor: this.floor,
      entrance: this.entrance,
    });
    if (problem || this.area === null || this.floor === null || this.entrance === null) {
      this.invalid.set(problem);
      return;
    }

    this.created.emit({
      id: '',
      jk_id: '',
      number: this.number.trim(),
      area: this.area,
      floor: this.floor,
      entrance: this.entrance,
      status: 'free',
      created_at: '',
    });
  }

  close(): void {
    if (this.saving()) return;
    this.closed.emit();
  }
}
