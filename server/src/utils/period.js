// Period maths in the workspace timezone (Vercel servers run in UTC).
// All ranges are [start, end) — start inclusive, end exclusive.
import { DateTime } from 'luxon';

/**
 * The period that contains `ref`.
 * @param {'daily'|'weekly'|'monthly'|'yearly'} period
 * @param {{ timezone?: string, weekStartDay?: number, monthStartDay?: number }} ws
 */
export function periodRange(period, ws = {}, ref = new Date()) {
  const zone = ws.timezone || 'Europe/London';
  const weekStartDay = ws.weekStartDay || 1; // 1 = Monday … 7 = Sunday (luxon uses the same numbering)
  const monthStartDay = ws.monthStartDay || 1;
  const now = DateTime.fromJSDate(ref, { zone });

  let start;
  let end;
  switch (period) {
    case 'daily':
      start = now.startOf('day');
      end = start.plus({ days: 1 });
      break;
    case 'weekly':
      start = now.startOf('day').minus({ days: (now.weekday - weekStartDay + 7) % 7 });
      end = start.plus({ weeks: 1 });
      break;
    case 'monthly': {
      // Financial month: e.g. monthStartDay 25 → 25 Jan to 24 Feb.
      let s = now.startOf('month').set({ day: monthStartDay });
      if (now < s) s = s.minus({ months: 1 });
      start = s;
      end = s.plus({ months: 1 });
      break;
    }
    case 'yearly':
      start = now.startOf('year');
      end = start.plus({ years: 1 });
      break;
    default:
      throw new Error(`Unknown period: ${period}`);
  }
  return { start: start.toJSDate(), end: end.toJSDate() };
}

/** Bucket key ('2026-11-29' or '2026-11') for chart series, in the workspace timezone. */
export function bucketKey(date, granularity, zone = 'Europe/London') {
  const dt = DateTime.fromJSDate(date, { zone });
  return granularity === 'day' ? dt.toISODate() : dt.toFormat('yyyy-LL');
}

/** Every bucket key between start and end, so charts get zero-filled gaps. */
export function bucketKeys(start, end, granularity, zone = 'Europe/London') {
  const keys = [];
  const unit = granularity === 'day' ? 'day' : 'month';
  let cursor = DateTime.fromJSDate(start, { zone }).startOf(unit);
  const stop = DateTime.fromJSDate(end, { zone });
  while (cursor < stop) {
    keys.push(granularity === 'day' ? cursor.toISODate() : cursor.toFormat('yyyy-LL'));
    cursor = cursor.plus({ [`${unit}s`]: 1 });
  }
  return keys;
}
