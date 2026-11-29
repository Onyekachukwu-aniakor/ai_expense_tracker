// Recurring transactions (scope §6.5). Occurrences are posted by the daily cron
// job and also "caught up" whenever the recurring page or dashboard loads, so
// nothing depends on the cron having run (useful locally and on Vercel Hobby).
import { DateTime } from 'luxon';
import { Account, RecurringRule, Transaction, Workspace } from '../models/index.js';
import { formatGBP } from '../utils/money.js';
import { checkAlerts } from './alert.service.js';
import { notify } from './notify.service.js';

const UNIT = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' };
const MONTHLY_FACTOR = { daily: 365 / 12, weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };
const MAX_CATCH_UP = 400; // per rule per run, so a very old start date can't loop forever

/** A 'YYYY-MM-DD' (stored as UTC midnight) → local midnight of that day in the workspace timezone. */
export function localDay(date, zone) {
  const iso = DateTime.fromJSDate(new Date(date), { zone: 'utc' }).toISODate();
  return DateTime.fromISO(iso, { zone }).toJSDate();
}

/** Date of occurrence n (local midnight). Counting from the start keeps e.g. the 31st on month ends. */
export function occurrenceDate(rule, index, zone) {
  return DateTime.fromJSDate(rule.startDate, { zone })
    .startOf('day')
    .plus({ [UNIT[rule.frequency]]: index * (rule.interval || 1) })
    .toJSDate();
}

/** The next occurrence for rule.nextIndex, or null when the series has ended. */
export function computeNextRun(rule, zone) {
  if (rule.maxOccurrences && rule.nextIndex >= rule.maxOccurrences) return null;
  const next = occurrenceDate(rule, rule.nextIndex, zone);
  if (rule.endDate && next > DateTime.fromJSDate(rule.endDate, { zone }).endOf('day').toJSDate()) return null;
  return next;
}

/** First index whose date is today or later (used when resuming a paused rule). */
export function firstIndexFrom(rule, from, zone) {
  let i = rule.nextIndex;
  const today = DateTime.fromJSDate(from, { zone }).startOf('day').toJSDate();
  while (occurrenceDate(rule, i, zone) < today && i - rule.nextIndex < 5000) i++;
  return i;
}

export const monthlyAmount = (rule) => Math.round((rule.amount * MONTHLY_FACTOR[rule.frequency]) / (rule.interval || 1));

async function defaultAccountId(workspaceId) {
  const a = (await Account.findOne({ workspaceId, isDefault: true, archived: false })) ?? (await Account.findOne({ workspaceId, archived: false }).sort({ createdAt: 1 }));
  return a?._id ?? null;
}

/**
 * Posts every approved, active occurrence that is due. Pass a workspaceId to
 * catch up one workspace, or nothing for all (cron). Returns { posted }.
 */
export async function postDueRules({ workspaceId } = {}) {
  const now = new Date();
  const filter = { status: 'approved', paused: false, nextRunAt: { $ne: null, $lte: now } };
  if (workspaceId) filter.workspaceId = workspaceId;
  const rules = await RecurringRule.find(filter).limit(1000);
  if (!rules.length) return { posted: 0 };

  const workspaces = new Map();
  let posted = 0;

  for (const rule of rules) {
    const key = String(rule.workspaceId);
    if (!workspaces.has(key)) workspaces.set(key, await Workspace.findById(rule.workspaceId));
    const ws = workspaces.get(key);
    if (!ws) continue;
    const zone = ws.timezone;
    let count = 0;

    while (rule.nextRunAt && rule.nextRunAt <= now && count < MAX_CATCH_UP) {
      // Claim this occurrence atomically, so two overlapping runs can't post it twice.
      const claimed = await RecurringRule.findOneAndUpdate(
        { _id: rule._id, nextIndex: rule.nextIndex, status: 'approved', paused: false },
        { $inc: { nextIndex: 1, postedCount: 1 }, $set: { lastPostedAt: now } },
        { returnDocument: 'after' },
      );
      if (!claimed) break;

      const needsAccount = rule.type !== 'transfer' && rule.paidBy !== 'personal';
      await Transaction.create({
        workspaceId: rule.workspaceId,
        createdBy: rule.createdBy,
        type: rule.type,
        amount: rule.amount,
        date: rule.nextRunAt,
        note: rule.note,
        categoryId: rule.categoryId,
        accountId: rule.accountId ?? (needsAccount ? await defaultAccountId(rule.workspaceId) : null),
        toAccountId: rule.toAccountId,
        costCentreId: rule.costCentreId,
        paidBy: rule.paidBy,
        status: 'approved',
        approvedAt: now,
        recurringRuleId: rule._id,
      });
      count++;
      rule.nextIndex = claimed.nextIndex;
      rule.postedCount = claimed.postedCount;
      rule.nextRunAt = computeNextRun(rule, zone);
      await RecurringRule.updateOne({ _id: rule._id }, { $set: { nextRunAt: rule.nextRunAt } });
    }

    if (count) {
      posted += count;
      await notify(rule.workspaceId, [rule.createdBy], {
        type: 'recurring_posted',
        title: `Recurring ${rule.type} posted: ${rule.note || formatGBP(rule.amount)}${count > 1 ? ` (${count} occurrences)` : ''}`,
        body: `${formatGBP(rule.amount)} each time.`,
        link: '/recurring',
      });
    }
  }

  // Budgets and income alerts may have changed.
  if (posted) for (const ws of workspaces.values()) if (ws) await checkAlerts(ws);
  return { posted };
}

/** Upcoming occurrences of approved, active rules within the next `days` days, soonest first. */
export function upcomingOccurrences(rules, zone, days = 30) {
  const until = DateTime.now().setZone(zone).endOf('day').plus({ days }).toJSDate();
  const list = [];
  for (const rule of rules) {
    if (rule.status !== 'approved' || rule.paused || !rule.nextRunAt) continue;
    const r = { ...(rule.toObject?.() ?? rule) };
    for (let i = r.nextIndex, n = 0; n < 62; i++, n++) {
      r.nextIndex = i;
      const date = computeNextRun(r, zone);
      if (!date || date > until) break;
      list.push({
        ruleId: rule._id,
        date,
        type: rule.type,
        amount: rule.amount,
        note: rule.note,
        category: rule.categoryId && typeof rule.categoryId === 'object' && rule.categoryId.name ? { id: rule.categoryId._id, name: rule.categoryId.name, color: rule.categoryId.color } : null,
        account: rule.accountId && typeof rule.accountId === 'object' && rule.accountId.name ? { id: rule.accountId._id, name: rule.accountId.name } : null,
        frequency: rule.frequency,
      });
    }
  }
  return list.sort((a, b) => a.date - b.date);
}
