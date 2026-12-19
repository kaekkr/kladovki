export type UserStatus = 'pending' | 'active' | 'rejected' | 'blocked';
export type OwnerType = 'person' | 'company';
export type PremisesKind = 'flat' | 'commercial';

/** What a user declares about the property they own in the ЖК. */
export interface Verification {
  owner_type: OwnerType;
  premises_kind: PremisesKind;
  premises_number: string;
  /** Full cadastral number of the premises, e.g. 21:319:021:848:8:154 — finds the ЖК. */
  premises_cadastral?: string;
  company_bin?: string;
  company_name?: string;
}

export interface User {
  id: string;
  email: string;
  /** superadmin = platform operator (no ЖК), works in /platform. */
  role: 'admin' | 'resident' | 'superadmin';
  full_name?: string;
  phone?: string;
  jk_id?: string;
  iin?: string;
  status?: UserStatus;
  review_comment?: string;
  owner_type?: OwnerType;
  premises_kind?: PremisesKind;
  premises_number?: string;
  premises_cadastral?: string;
  company_bin?: string;
  company_name?: string;
  /** At the last login egov no longer listed the user as an owner in their ЖК. */
  ownership_lost?: boolean;
  created_at?: string;
  /** Set after the ОСИ reset the password: the user must choose a new one. */
  must_change_password?: boolean;
}

export interface LoginPayload {
  login?: string; // IIN, email or phone
  email?: string;
  phone?: string;
  password: string;
}

/** What the user says about who owns the premises; egov supplies the premises. */
export interface OwnerDeclaration {
  owner_type: OwnerType;
  company_bin?: string;
  company_name?: string;
}

export interface RegisterPayload extends OwnerDeclaration {
  /** Version of the resident agreement the user accepted on the form. */
  accepted_terms_version: string;
  full_name: string;
  phone: string;
  password: string;
  jk_id?: string;
  iin: string;
}

export interface LoginResponse extends User {
  access_token: string;
  token_type: string;
}
