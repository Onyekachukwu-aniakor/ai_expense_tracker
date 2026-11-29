import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { RecurringRule, Transaction, Workspace } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { cleanupExpiredDemos } from '../services/demo.service.js';
import { financeApproverIds } from '../services/approval.service.js';
import { notify } from '../services/notify.service.js';
import { postDueRules } from '../services/recurring.service.js';
import { sendUpcomingBillAlerts, sendWeeklySummaries } from '../services/digest.service.js';
import { DateTime } from 'luxon';
import { formatGBP } from '../utils/money.js';

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Accepts the secret as `x-cron-secret: <secret>` (Postman) or
 * `Authorization: Bearer <secret>` (what Vercel Cron sends).
 */
export function requireCronSecret(req, _res, next) {
  if (!env.CRON_SECRET) throw new HttpError(503, 'CRON_SECRET is not configured');
  const header = req.get('x-cron-secret') ?? req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!safeEqual(header, env.CRON_SECRET)) throw new HttpError(401, 'Invalid cron secret');
  next();
}

/** The moment `days` working days (Mon–Fri) before now. */
function workingDaysAgo(days) {
  const d = new Date();
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return d;
}

/** Reminds approvers about items pending longer than the workspace's reminder delay (default 3 working days). Once per item. */
async function sendApprovalReminders() {
  let sent = 0;
  const workspaces = await Workspace.find({ type: 'company' }, { approvalSettings: 1 }).lean();
  for (const ws of workspaces) {
    const before = workingDaysAgo(ws.approvalSettings?.reminderDays ?? 3);
    for (const Model of [Transaction, RecurringRule]) {
      const filter = { workspaceId: ws._id, status: { $in: ['pending_manager', 'pending_finance'] }, submittedAt: { $lte: before }, remindedAt: null };
      if (Model === Transaction) filter.deletedAt = null;
      for (const item of await Model.find(filter)) {
        const to = item.status === 'pending_manager' ? [item.currentApproverId] : await financeApproverIds(ws._id, item.createdBy);
        const what = item.note ? `"${item.note}"` : 'An expense';
        await notify(ws._id, to, {
          type: 'approval_reminder',
          title: `Reminder: ${what} (${formatGBP(item.amount)}) is still waiting for your approval`,
          link: '/approvals',
        });
        item.remindedAt = new Date();
        await item.save();
        sent++;
      }
    }
  }
  return sent;
}

// GET or POST /api/cron/daily   (Vercel Cron calls it once a day; ?weekly=1 forces the weekly summary)
export async function runDaily(req, res) {
  const now = new Date();
  const recurring = await postDueRules();
  const reminders = await sendApprovalReminders();
  const bills = await sendUpcomingBillAlerts(now);
  const monday = DateTime.fromJSDate(now, { zone: 'Europe/London' }).weekday === 1;
  const weekly = monday || req.query.weekly === '1' ? await sendWeeklySummaries(now) : 0;
  const demo = await cleanupExpiredDemos();
  res.json({ ranAt: now, recurringPosted: recurring.posted, approvalReminders: reminders, upcomingBillAlerts: bills, weeklySummaries: weekly, demoCleanup: demo });
}
