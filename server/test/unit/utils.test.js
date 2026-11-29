import { describe, expect, it } from 'vitest';
import { periodRange } from '../../src/utils/period.js';
import { channelsFor, resolvePrefs } from '../../src/utils/notificationPrefs.js';
import { computeNextRun, monthlyAmount, occurrenceDate } from '../../src/services/recurring.service.js';
import { formatGBP } from '../../src/utils/money.js';
import { DateTime } from 'luxon';

/** Local London date of a Date (period starts are local midnights, i.e. 23:00 UTC in summer). */
const londonDay = (d) => DateTime.fromJSDate(d, { zone: 'Europe/London' }).toISODate();

const london = { timezone: 'Europe/London', weekStartDay: 1, monthStartDay: 1 };
const iso = (d) => d.toISOString();

describe('periodRange (workspace timezone)', () => {
  it('monthly uses the financial month start day', () => {
    const r = periodRange('monthly', { ...london, monthStartDay: 25 }, new Date('2026-11-10T12:00:00Z'));
    // 25 Oct 2026 is the day the clocks go back, so London midnight is still BST (23:00 UTC).
    expect(iso(r.start)).toBe('2026-10-24T23:00:00.000Z');
    expect(iso(r.end)).toBe('2026-11-25T00:00:00.000Z');
    expect(londonDay(r.start)).toBe('2026-10-25');
  });
  it('weekly starts on the workspace week start day', () => {
    const r = periodRange('weekly', london, new Date('2026-11-29T12:00:00Z')); // a Sunday
    expect(iso(r.start)).toBe('2026-11-23T00:00:00.000Z'); // Monday
  });
  it('respects British Summer Time', () => {
    const r = periodRange('daily', london, new Date('2026-07-15T12:00:00Z'));
    expect(iso(r.start)).toBe('2026-07-14T23:00:00.000Z');
  });
});

describe('recurring schedule', () => {
  const rule = { startDate: new Date('2026-01-31T00:00:00Z'), frequency: 'monthly', interval: 1, nextIndex: 0, maxOccurrences: null, endDate: null };
  it('keeps month-end dates instead of drifting', () => {
    expect(londonDay(occurrenceDate(rule, 1, 'Europe/London'))).toBe('2026-02-28');
    expect(londonDay(occurrenceDate(rule, 2, 'Europe/London'))).toBe('2026-03-31');
  });
  it('stops after maxOccurrences', () => {
    expect(computeNextRun({ ...rule, nextIndex: 3, maxOccurrences: 3 }, 'Europe/London')).toBeNull();
  });
  it('converts amounts to a monthly figure', () => {
    expect(monthlyAmount({ amount: 1200, frequency: 'weekly', interval: 1 })).toBe(5200);
    expect(monthlyAmount({ amount: 12000, frequency: 'yearly', interval: 1 })).toBe(1000);
  });
});

describe('notification preferences', () => {
  it('merges saved values over the defaults', () => {
    const p = resolvePrefs({ notificationPrefs: { budget_alerts: { email: false } } });
    expect(p.budget_alerts).toEqual({ inApp: true, email: false });
    expect(p.large_expense.threshold).toBe(50000);
  });
  it('respects channel limits and always-on types', () => {
    expect(channelsFor({}, 'recurring_posted')).toEqual({ inApp: true, email: false });
    expect(channelsFor({ notificationPrefs: { recurring_posted: { email: true } } }, 'recurring_posted').email).toBe(false);
    expect(channelsFor({ notificationPrefs: { approval_approved: {} } }, 'ownership_transfer')).toEqual({ inApp: true, email: true });
  });
});

it('formats pence as pounds', () => {
  expect(formatGBP(123456)).toBe('£1,234.56');
});
