import { OwnerType, PremisesKind } from '../auth/auth.models';

export type RentalStatus = 'locked' | 'active' | 'expired' | 'cancelled';

export interface Rental {
  id: string;

  storage_id: string;
  storage_number: string;

  user_id: string;
  user_name: string;
  user_phone: string;
  owner_type?: OwnerType;
  premises_kind?: PremisesKind;
  premises_number?: string;
  company_name?: string;
  /** egov no longer lists the tenant as an owner in the ЖК. */
  ownership_lost?: boolean;
  /** The tariff went down and the tenant hasn't chosen yet: longer term or refund. */
  tariff_choice?: {
    request_id: string;
    old_price: number;
    new_price: number;
    amount: number;
    created_at: string;
  };

  jk_id: string;

  months: number;
  price_per_month: number;
  total_paid: number;
  /** Money the ОСИ still has to return (tariff refund chosen, not yet paid back). total_paid is not reduced until then. */
  refund_pending?: number;

  starts_at: string;
  ends_at: string;

  status: RentalStatus;
  created_at: string;

  /** Record of a forced termination for debt (agreement п. 5.2), if any. */
  termination?: Termination;
}

export interface Termination {
  reason: string;
  note: string;
  police: boolean;
  costs: number;
  created_at: string;
}
