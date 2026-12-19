import { describe, expect, it } from 'vitest';

import {
  canBook,
  propertyLabel,
  rentalProperty,
  residentStatusLabel,
  ownerProblem,
} from './resident-display';

describe('resident display', () => {
  it('labels every status in Russian', () => {
    expect(residentStatusLabel('pending')).toBe('Собственность не подтверждена');
    expect(residentStatusLabel('active')).toBe('Собственник');
    expect(residentStatusLabel('rejected')).toBe('Собственность не подтверждена');
    expect(residentStatusLabel('blocked')).toBe('Заблокирован');
  });

  it('describes the property of a person and of a company', () => {
    expect(propertyLabel({ owner_type: 'person', premises_kind: 'flat', premises_number: '45' })).toBe('Кв. 45');
    expect(
      propertyLabel({
        owner_type: 'company',
        premises_kind: 'commercial',
        premises_number: '3',
        company_name: 'ТОО Аптека',
        company_bin: '180940012345',
      }),
    ).toBe('Помещение 3 · ТОО Аптека (БИН 180940012345)');
  });

  it('only approved residents (and admins) can book', () => {
    expect(canBook({ role: 'resident', status: 'active' })).toBe(true);
    expect(canBook({ role: 'resident', status: 'pending' })).toBe(false);
    expect(canBook({ role: 'resident', status: 'blocked' })).toBe(false);
    expect(canBook({ role: 'resident', status: 'active', ownership_lost: true })).toBe(false);
    expect(canBook({ role: 'admin', status: 'active' })).toBe(true);
    expect(canBook(null)).toBe(false);
  });

  it('validates who owns the premises (egov finds the premises itself)', () => {
    expect(ownerProblem({ owner_type: 'person' })).toBeNull();
    const company = { owner_type: 'company' as const, company_bin: '180940012345', company_name: 'ТОО А' };
    expect(ownerProblem(company)).toBeNull();
    expect(ownerProblem({ ...company, company_bin: '1809' })).toMatch(/БИН/);
    expect(ownerProblem({ ...company, company_name: '' })).toMatch(/название/);
  });
});

describe('rentalProperty', () => {
  it('names the flat or the company premises, and nothing when unknown', () => {
    expect(rentalProperty({ owner_type: 'person', premises_kind: 'flat', premises_number: '71' })).toBe('Кв. 71');
    expect(
      rentalProperty({ owner_type: 'company', premises_kind: 'commercial', premises_number: '3', company_name: 'ТОО «Тест»' }),
    ).toBe('Помещение 3 · ТОО «Тест»');
    expect(rentalProperty({ owner_type: 'person', premises_kind: 'flat', premises_number: '' })).toBe('');
  });
});
