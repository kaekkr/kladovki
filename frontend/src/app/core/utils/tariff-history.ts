import { TariffHistoryEntry } from '../models/settings';

export interface TariffChange {
  id: string;
  changedAt: string;
  amount: number;
  previous: number | null;
  direction: 'up' | 'down' | null;
}

/**
 * Newest-first log with the previous tariff next to each one. Repeats of the
 * same tariff (older servers logged every save of the settings page) are skipped.
 */
export function tariffChanges(entries: readonly TariffHistoryEntry[]): TariffChange[] {
  return entries
    .map((e, i): TariffChange => {
      const previous = entries[i + 1]?.amount ?? null;
      return {
        id: e.id,
        changedAt: e.changed_at,
        amount: e.amount,
        previous,
        direction: previous === null || previous === e.amount ? null : e.amount < previous ? 'down' : 'up',
      };
    })
    .filter((c) => c.previous !== c.amount);
}
