// Scheduled emails/alerts run by the daily cron (scope §10):
// - "Recurring bill due in 3 days" alerts
// - the Monday weekly spending summary (email)
import { DateTime } from 'luxon';
import { env } from '../config/env.js';
import { Budget, Membership, RecurringRule, Transaction, User, Workspace } from '../models/index.js';
import { formatGBP } from '../utils/money.js';
import { resolvePrefs } from '../utils/notificationPrefs.js';
import { sendWeeklySummaryEmail } from '../utils/email.js';
import { countedFilter } from './balance.service.js';
import { withProgress } from './budget.service.js';
import { notify } from './notify.service.js';

const SEES_EVERYTHING = ['owner', 'admin', 'finance', 'auditor'];

/** Alerts the creator of each recurring expense due in 3 days (once per occurrence). */
export async function sendUpcomingBillAlerts(now = new Date()) {
  let sent = 0;
  const rules = await RecurringRule.find({
    type: 'expense',
    status: 'approved',
    paused: false,
    nextRunAt: { $gt: now, $lte: new Date(now.getTime() + 4 * 86_400_000) },
  });
  const zones = new Map();
  for (const rule of rules) {
    const key = String(rule.workspaceId);
    if (!zones.has(key)) zones.set(key, (await Workspace.findById(rule.workspaceId, { timezone: 1 }).lean())?.timezone ?? 'Europe/London');
    const zone = zones.get(key);
    const days = Math.round(DateTime.fromJSDate(rule.nextRunAt, { zone }).startOf('day').diff(DateTime.fromJSDate(now, { zone }).startOf('day'), 'days').days);
    if (days !== 3) continue;
    if (rule.billReminderFor && rule.billReminderFor.getTime() === rule.nextRunAt.getTime()) continue;
    await notify(rule.workspaceId, [rule.createdBy], {
      type: 'bill_upcoming',
      title: `${rule.note || 'A recurring bill'} (${formatGBP(rule.amount)}) is due in 3 days`,
      body: `Due ${DateTime.fromJSDate(rule.nextRunAt, { zone }).toFormat('cccc d LLLL')}.`,
      link: '/recurring',
    });
    rule.billReminderFor = rule.nextRunAt;
    await rule.save();
    sent++;
  }
  return sent;
}

/**
 * Weekly summary emails: one per person per workspace, for the last 7 days.
 * Owner/Admin/Finance/Auditor (and individuals) get workspace totals; Members get their own.
 * Skips anyone emailed in the last 6 days, so a second cron run can't double-send.
 */
export async function sendWeeklySummaries(now = new Date()) {
  let sent = 0;
  const memberships = await Membership.find({ $or: [{ lastWeeklySummaryAt: null }, { lastWeeklySummaryAt: { $lt: new Date(now.getTime() - 6 * 86_400_000) } }] }).lean();
  const users = new Map();
  for (const m of memberships) {
    if (!users.has(String(m.userId))) users.set(String(m.userId), await User.findById(m.userId, { email: 1, firstName: 1, notificationPrefs: 1, isDemo: 1 }).lean());
    const user = users.get(String(m.userId));
    if (!user || user.isDemo || !resolvePrefs(user).weekly_summary.email) continue;
    const ws = await Workspace.findById(m.workspaceId).lean();
    if (!ws || ws.isDemo) continue;

    const full = ws.type === 'individual' || SEES_EVERYTHING.includes(m.role);
    const start = DateTime.fromJSDate(now, { zone: ws.timezone }).startOf('day').minus({ days: 7 }).toJSDate();
    const match = { ...countedFilter(ws._id), date: { $gte: start, $lt: now }, type: { $in: ['income', 'expense'] } };
    if (!full) match.createdBy = m.userId;
    const totals = await Transaction.aggregate([{ $match: match }, { $group: { _id: '$type', total: { $sum: '$amount' }, count: { $sum: 1 } } }]);
    const income = totals.find((t) => t._id === 'income')?.total ?? 0;
    const spent = totals.find((t) => t._id === 'expense')?.total ?? 0;
    const count = totals.reduce((s, t) => s + t.count, 0);
    const top = await Transaction.aggregate([
      { $match: { ...match, type: 'expense' } },
      { $group: { _id: '$categoryId', total: { $sum: '$amount' } } },
      { $sort: { total: -1 } },
      { $limit: 3 },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'c' } },
    ]);

    const rows = [[full ? 'Spent' : 'You spent', formatGBP(spent)], ...(full ? [['Money in', formatGBP(income)]] : []), ['Transactions', String(count)]];
    const highlights = top.length ? [`Top spending: ${top.map((t) => `${t.c[0]?.name ?? 'Uncategorised'} ${formatGBP(t.total)}`).join(', ')}`] : ['No spending recorded last week.'];
    if (full) {
      const budgets = await Promise.all((await Budget.find({ workspaceId: ws._id })).map((b) => withProgress(b, ws, now)));
      for (const b of budgets.filter((x) => x.percentUsed >= 80)) highlights.push(`${b.categoryName ?? b.costCentreName ?? 'Overall'} ${b.period} budget is at ${Math.round(b.percentUsed)}%`);
    }

    await sendWeeklySummaryEmail({ to: user.email, firstName: user.firstName, workspaceName: ws.name, rows, highlights, url: `${env.APP_URL}/dashboard` });
    await Membership.updateOne({ _id: m._id }, { lastWeeklySummaryAt: now });
    sent++;
  }
  return sent;
}
