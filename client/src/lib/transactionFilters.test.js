import { describe, expect, it } from 'vitest';
import { activeChips, apiFiltersFromParams, datePresets, filterProblems, panelFilterCount } from './transactionFilters';

const P = (s) => new URLSearchParams(s);

describe('apiFiltersFromParams', () => {
  it('converts pounds to pence and keeps valid values only', () => {
    expect(apiFiltersFromParams(P('min=10&max=99.5&from=2026-11-01&to=bad&tag=food&mine=true'))).toEqual({
      minAmount: 1000,
      maxAmount: 9950,
      from: '2026-11-01',
      tag: 'food',
      mine: 'true',
      sort: '-date',
    });
  });
  it('ignores amounts that are not numbers', () => {
    expect(apiFiltersFromParams(P('min=abc')).minAmount).toBeUndefined();
  });
});

describe('panel helpers', () => {
  it('counts active panel filters', () => {
    expect(panelFilterCount(P('from=2026-01-01&tag=x&type=expense'))).toBe(2);
  });
  it('spots impossible ranges', () => {
    expect(filterProblems(P('from=2026-12-01&to=2026-11-01'))).toHaveLength(1);
    expect(filterProblems(P('min=50&max=10'))).toHaveLength(1);
    expect(filterProblems(P('min=10&max=50'))).toHaveLength(0);
  });
  it('builds readable chips', () => {
    const chips = activeChips(P('from=2026-11-01&to=2026-11-30&min=10&accountId=a1&submittedBy=u1&mine=true'), {
      accounts: [{ id: 'a1', name: 'Savings' }],
      members: [{ userId: 'u1', firstName: 'Ada', lastName: 'Lee' }],
    });
    expect(chips.map((c) => c.label)).toEqual(['1 Nov 2026 – 30 Nov 2026', 'At least £10.00', 'Account: Savings', 'By Ada Lee', 'Only mine']);
    expect(chips[0].keys).toEqual(['from', 'to']);
  });
  it('makes date presets from a given day', () => {
    const [thisMonth, lastMonth] = datePresets(new Date(2026, 0, 15));
    expect(thisMonth).toMatchObject({ from: '2026-01-01', to: '2026-01-31' });
    expect(lastMonth).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
  });
});
