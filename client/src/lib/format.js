// Money is integer pence everywhere (£12.50 = 1250). Dates are shown en-GB.

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const gbpWhole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const gbpCompact = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1 });

/** 1250 → "£12.50" */
export const formatGBP = (pence) => gbp.format((pence ?? 0) / 100);
/** 125000 → "£1,250" */
export const formatGBPWhole = (pence) => gbpWhole.format(Math.round((pence ?? 0) / 100));
/** 1250000 → "£12.5K" (chart axes) */
export const formatGBPCompact = (pence) => gbpCompact.format((pence ?? 0) / 100);

/** 1250 → { whole: "£12", pence: ".50" } for the big balance figure. */
export function splitGBP(pence) {
  const s = formatGBP(pence);
  const i = s.lastIndexOf('.');
  return i === -1 ? { whole: s, pence: '' } : { whole: s.slice(0, i), pence: s.slice(i) };
}

/** Signed amount for a transaction row: "+£3,850.00" / "−£64.20" / "£500.00". */
export function formatSigned(tx) {
  if (tx.type === 'income') return '+' + formatGBP(tx.amount);
  if (tx.type === 'expense') return tx.amount < 0 ? '+' + formatGBP(-tx.amount) : '−' + formatGBP(tx.amount); // negative = Finance reversal
  return formatGBP(tx.amount);
}

/** "12.5" or "12.50" or "£1,250" → 1250 pence. Returns NaN for anything else. */
export function poundsToPence(input) {
  const clean = String(input ?? '').replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return NaN;
  return Math.round(parseFloat(clean) * 100);
}

/** 1250 → "12.50" (for editing in an input) */
export const penceToPounds = (pence) => ((pence ?? 0) / 100).toFixed(2);

/** Date → "29/11/2026" */
export const formatDate = (d) => new Date(d).toLocaleDateString('en-GB');

/** Date → "Sun 29 Nov" */
export const formatDayHeading = (d) =>
  new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** Date → "Sun 29 Nov 2026" */
export const formatLongDate = (d) =>
  new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** Date → "29/11 · 14:05" */
export const formatShortDateTime = (d) => {
  const date = new Date(d);
  return `${date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })} · ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Date → "2026-11-29" in local time (for <input type="date"> and API query params). */
export function toISODate(d = new Date()) {
  const date = new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "2026-11" → "NOV", "2026-11-29" → "29" (chart axis labels from the API's bucket keys). */
export function bucketLabel(key) {
  const parts = String(key).split('-');
  if (parts.length === 2) {
    return new Date(Number(parts[0]), Number(parts[1]) - 1, 1).toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
  }
  return parts[2] ?? key;
}

export function greetingFor(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export const initials = (...names) =>
  names
    .map((n) => String(n ?? '').match(/[\p{L}\p{N}]/u)?.[0]) // first letter or digit, so "(demo)" adds nothing
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase();
