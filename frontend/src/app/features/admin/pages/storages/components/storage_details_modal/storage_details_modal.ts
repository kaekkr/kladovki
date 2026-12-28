import { Component, EventEmitter, Input, Output, computed, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { FocusTrap } from '../../../../../../shared/directives/focus-trap';
import { Storage } from '../../../../../../core/models/storage';
import { StorageHistory } from '../storage_history/storage_history';
import { StoragePhotoEditor } from '../storage_photo_editor/storage_photo_editor';
import { StorageTenant } from '../storage_tenant/storage_tenant';
import { formatArea } from '../../../../../../core/utils/area';
import { StorageField, storageFormProblem, storageServerProblem } from '../../../../../../core/utils/storage-form';
import { BackdropClose } from '../../../../../../shared/directives/backdrop-close';
import { FieldError } from '../../../../../../shared/components/field-error/field-error';
import { focusInvalidField } from '../../../../../../shared/components/field-error/focus-invalid';
import { FieldProblem, fieldMessage, formMessage } from '../../../../../../core/utils/field-problem';

@Component({
  selector: 'app-admin-storage-details-modal',
  standalone: true,
  imports: [FieldError, BackdropClose, CommonModule, FormsModule, FocusTrap, StorageHistory, StoragePhotoEditor, StorageTenant],
  templateUrl: './storage_details_modal.html',
})
export class AdminStorageDetailsModal {
  private current: Storage | null = null;

  /** A new object after a successful save ends the edit mode; an error keeps it open. */
  @Input() set storage(value: Storage | null) {
    if (value !== this.current) {
      this.editing.set(false);
      this.saving.set(false);
    }
    this.current = value;
  }
  get storage(): Storage | null {
    return this.current;
  }

  /** Server error of the last save, shown inside the modal. */
  @Input() set error(value: string | null) {
    this.errorText.set(value);
    if (value) this.saving.set(false);
  }
  errorText = signal<string | null>(null);

  /** Number, area, floor and entrance can be changed only while the room is free (server rule). */
  get editable(): boolean {
    return this.current?.status === 'free';
  }

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Storage>();
  @Output() deleteRequested = new EventEmitter<Storage>();
  @Output() photoChanged = new EventEmitter<Storage>();

  private photoEditor = viewChild(StoragePhotoEditor);

  formatArea = formatArea;
  editing = signal(false);

  editNumber = '';
  editArea = 0;
  editFloor = 0;
  editEntrance = 0;

  saving = signal(false);
  private invalid = signal<FieldProblem<StorageField> | null>(null);
  problem = computed(() => this.invalid() ?? storageServerProblem(this.errorText()));
  formMessage = formMessage;

  constructor() {
    focusInvalidField(this.problem);
  }

  message(field: string): string | null {
    return fieldMessage(this.problem(), field);
  }

  startEdit(): void {
    if (!this.storage || this.photoEditor()?.busy()) {
      return;
    }

    this.editNumber = this.storage.number;
    this.editArea = this.storage.area;
    this.editFloor = this.storage.floor;
    this.editEntrance = this.storage.entrance;

    this.editing.set(true);
  }

  cancelEdit(): void {
    this.invalid.set(null);
    this.editing.set(false);
  }

  save(): void {
    if (!this.storage) {
      return;
    }
    const problem = storageFormProblem({
      number: this.editNumber,
      area: this.editArea,
      floor: this.editFloor,
      entrance: this.editEntrance,
    });
    this.invalid.set(problem);
    if (problem) {
      return;
    }

    this.saving.set(true);
    this.errorText.set(null);

    this.saved.emit({
      ...this.storage,
      number: this.editNumber,
      area: this.editArea,
      floor: this.editFloor,
      entrance: this.editEntrance,
    });
  }

  close(): void {
    if (this.saving() || this.photoEditor()?.busy()) {
      return;
    }

    this.closed.emit();
  }
}
