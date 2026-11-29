// Transaction filters (scope §6.7) live in the URL so they survive a refresh and
// can be shared. This module converts between URL params and API query params.
import { formatGBP, poundsToPence, toISODate } from './format';

/** URL params used by the "More filters" panel (amounts are in pounds in the URL). */
export const PANEL_KEYS = ['from', 'to', 'accountId', 'tag', 'min', 'max', 'costCentreId', 'submittedBy', 'mine'];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** URLSearchParams → API query object (only valid values; amounts converted to pence). */
export function apiFiltersFromParams(params) {
  const get = (k) => params.get(k) ?? '';
  const out = {};
  for (const k of ['type', 'status', 'categoryId', 'accountId', 'tag', 'costCentreId', 'submittedBy']) if (get(k)) out[k] = get(k);
  if (ISO_DATE.test(get('from'))) out.from = get('from');
  if (ISO_DATE.test(get('to'))) out.to = get('to');
  const min = poundsToPence(get('min'));
  const max = poundsToPence(get('max'));
  if (get('min') && !Number.isNaN(min)) out.minAmount = min;
  if (get('max') && !Number.isNaN(max)) out.maxAmount = max;
  if (get('mine') === 'true') out.mine = 'true';
  out.sort = get('sort') || '-date';
  return out;
}

/** How many "More filters" panel filters are set (for the button badge). */
export const panelFilterCount = (params) => PANEL_KEYS.filter((k) => params.get(k)).length;

/** Problems with the panel values, e.g. a "to" date before "from". */
export function filterProblems(params) {
  const problems = [];
  const from = params.get('from');
  const to = params.get('to');
  if (from && to && from > to) problems.push('The "to" date is before the "from" date.');
  for (const k of ['min', 'max']) {
    const v = params.get(k);
    if (v && Number.isNaN(poundsToPence(v))) problems.push(`"${v}" isn't an amount.`);
  }
  const min = poundsToPence(params.get('min') ?? '');
  const max = poundsToPence(params.get('max') ?? '');
  if (!Number.isNaN(min) && !Number.isNaN(max) && params.get('min') && params.get('max') && min > max) problems.push('The minimum amount is above the maximum.');
  return problems;
}

const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Removable chips for the active panel filters.
 * lookups: { accounts, costCentres, members } (arrays with id/userId + name).
 */
export function activeChips(params, { accounts = [], costCentres = [], members = [] } = {}) {
  const chips = [];
  const from = params.get('from');
  const to = params.get('to');
  if (from || to) {
    chips.push({ keys: ['from', 'to'], label: from && to ? `${fmtDate(from)} – ${fmtDate(to)}` : from ? `From ${fmtDate(from)}` : `Until ${fmtDate(to)}` });
  }
  const min = params.get('min');
  const max = params.get('max');
  if (min || max) {
    const f = (v) => formatGBP(poundsToPence(v));
    chips.push({ keys: ['min', 'max'], label: min && max ? `${f(min)} – ${f(max)}` : min ? `At least ${f(min)}` : `Up to ${f(max)}` });
  }
  const acc = params.get('accountId');
  if (acc) chips.push({ keys: ['accountId'], label: `Account: ${accounts.find((a) => a.id === acc)?.name ?? 'selected'}` });
  const tag = params.get('tag');
  if (tag) chips.push({ keys: ['tag'], label: `Tag: ${tag}` });
  const cc = params.get('costCentreId');
  if (cc) chips.push({ keys: ['costCentreId'], label: `Cost centre: ${costCentres.find((c) => c.id === cc)?.name ?? 'selected'}` });
  const who = params.get('submittedBy');
  if (who) {
    const m = members.find((x) => x.userId === who);
    chips.push({ keys: ['submittedBy'], label: `By ${m ? `${m.firstName} ${m.lastName}` : 'someone'}` });
  }
  if (params.get('mine') === 'true') chips.push({ keys: ['mine'], label: 'Only mine' });
  return chips;
}

/** Quick date ranges for the filter panel and the dashboard. `now` is injectable for tests. */
export function datePresets(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const iso = (d) => toISODate(d);
  return [
    { id: 'this-month', label: 'This month', from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) },
    { id: 'last-month', label: 'Last month', from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) },
    { id: 'last-3-months', label: 'Last 3 months', from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) },
    { id: 'this-year', label: 'This year', from: `${y}-01-01`, to: `${y}-12-31` },
  ];
}
