export type RequestType = 'tariff_recalc' | 'early_termination' | 'payment_refund';
export type RequestStatus = 'awaiting_choice' | 'open' | 'done' | 'rejected';

export interface TenantRequest {
  id: string;
  jk_id: string;
  user_id: string;
  user_name: string;
  user_phone: string;
  rental_id: string;
  storage_number: string;
  type: RequestType;
  status: RequestStatus;
  amount: number;
  choice: '' | 'extend' | 'refund';
  old_price: number;
  new_price: number;
  comment: string;
  resolution: string;
  /** For tariff_recalc: the day the tariff was reduced. */
  created_at: string;
  resolved_at: string | null;
  /** tariff_recalc: amount = unused_value × (1 − new_price/old_price) + carried_amount, as of created_at. */
  unused_value?: number;
  /** tariff_recalc: part of amount left from an earlier reduction the tenant hadn't answered. */
  carried_amount?: number;
  /** The invoice was sent before the reduction and paid after it: unused_value is that payment. */
  late_invoice?: boolean;
  /** tariff_recalc: paid until, on the day of the reduction. */
  ends_before?: string;
  /** tariff_recalc: end date with the free extension — offered, or applied. */
  extend_until?: string;
}
