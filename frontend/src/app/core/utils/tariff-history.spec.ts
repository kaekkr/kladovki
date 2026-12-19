import { describe, expect, it } from 'vitest';

import { tariffChanges } from './tariff-history';

const entry = (id: string, amount: number) => ({ id, jk_id: 'jk', amount, changed_at: `2026-11-${id}T00:00:00Z` });

describe('tariffChanges', () => {
  it('shows what each tariff replaced and skips repeats', () => {
    const list = tariffChanges([entry('21', 1400), entry('20', 1500), entry('19', 1500), entry('10', 1300)]);
    expect(list.map((c) => [c.previous, c.amount, c.direction])).toEqual([
      [1500, 1400, 'down'],
      [1300, 1500, 'up'],
      [null, 1300, null],
    ]);
    expect(list[1].changedAt).toBe('2026-11-19T00:00:00Z'); // the real change, not the repeat
  });

  it('is empty without history', () => {
    expect(tariffChanges([])).toEqual([]);
  });
});
