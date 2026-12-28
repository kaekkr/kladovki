import { PropertyInfo } from '../utils/resident-display';

export type StorageStatus = 'free' | 'occupied' | 'locked';

export interface Storage {
  id: string;
  jk_id: string;
  number: string;
  area: number;
  floor: number;
  entrance: number;
  status: StorageStatus;
  created_at: string;
  transfer_to_iin?: string | null;
  transfer_until?: string | null;
  /** Changes with every upload; absent = no photo. */
  photo_version?: string;
}

/** How a rental ended; `ended` = over, but the reason is not recorded. */
export type RentalOutcome =
  | 'active'
  | 'early_termination'
  | 'cancelled'
  | 'released_for_debt'
  | 'handed_over'
  | 'ended';

/** One past or current tenant of a unit (ОСИ only). */
export interface StorageHistoryItem extends Omit<PropertyInfo, 'company_bin'> {
  rental_id: string;
  user_name: string;
  user_phone: string;
  starts_at: string;
  paid_until: string;
  outcome: RentalOutcome;
  /** null = still running or not recorded. */
  ended_at: string | null;
}

export interface CreateStorageRequest {
  jk_id?: string;
  number: string;
  area: number;
  floor: number;
  entrance: number;
}

export interface UpdateStorageRequest {
  number: string;
  area: number;
  floor: number;
  entrance: number;
  status: StorageStatus;
}
