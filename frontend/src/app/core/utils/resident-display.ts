import { OwnerType, PremisesKind, UserStatus } from '../auth/auth.models';

export interface PropertyInfo {
  owner_type: OwnerType;
  premises_kind: PremisesKind;
  premises_number: string;
  company_bin?: string;
  company_name?: string;
}

export function residentStatusLabel(status: UserStatus): string {
  switch (status) {
    case 'pending':
    case 'rejected':
      // Accounts from before the ownership check; the resident asks for it again themselves.
      return 'Собственность не подтверждена';
    case 'active':
      return 'Собственник';
    case 'blocked':
      return 'Заблокирован';
  }
}

/** "Кв. 45" or "Помещение 3 · ТОО Аптека (БИН …)". */
export function propertyLabel(p: PropertyInfo): string {
  const place = (p.premises_kind === 'commercial' ? 'Помещение ' : 'Кв. ') + p.premises_number;
  return p.owner_type === 'company' ? `${place} · ${p.company_name} (БИН ${p.company_bin})` : place;
}

/** The same for a rental in the ОСИ panel; '' when the premises are unknown (old accounts). */
export function rentalProperty(
  r: Partial<Pick<PropertyInfo, 'owner_type' | 'premises_kind' | 'premises_number' | 'company_name'>>,
): string {
  const place = r.premises_number
    ? (r.premises_kind === 'commercial' ? 'Помещение ' : 'Кв. ') + r.premises_number
    : '';
  const company = r.owner_type === 'company' ? (r.company_name ?? '') : '';
  return [place, company].filter(Boolean).join(' · ');
}

/** Only current owners confirmed by egov may book or renew (user agreement п. 2.1). */
export function canBook(
  user: { role: string; status?: UserStatus; ownership_lost?: boolean } | null,
): boolean {
  if (!user) return false;
  return (
    user.role !== 'resident' || ((user.status ?? 'active') === 'active' && !user.ownership_lost)
  );
}

/** Who owns the premises: a person, or a company (БИН + name). egov finds the premises itself. */
export function ownerProblem(o: {
  owner_type: OwnerType;
  company_bin?: string;
  company_name?: string;
}): string | null {
  if (o.owner_type !== 'company') return null;
  if (!/^\d{12}$/.test((o.company_bin ?? '').trim()))
    return 'БИН компании должен состоять из 12 цифр';
  if (!(o.company_name ?? '').trim()) return 'Укажите название компании';
  return null;
}
