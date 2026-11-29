// Budget and income alerts (scope §10). Checked whenever an approved expense is
// saved, so alerts arrive immediately; each alert is sent once per period.
import { AlertLog, Membership, Transaction, User } from '../models/index.js';
import { resolvePrefs } from '../utils/notificationPrefs.js';
import { notify } from './notify.service.js';
import { formatGBP } from '../utils/money.js';
import { periodRange } from '../utils/period.js';
import { countedFilter } from './balance.service.js';
import { budgetsWithProgress } from './budget.service.js';

const BUDGET_THRESHOLDS = [80, 100];
const INCOME_THRESHOLDS = [90, 100];

/** Returns true if this alert hasn't been sent yet this period (and records it). */
async function claimAlert(entry) {
  try {
    await AlertLog.create(entry);
    return true;
  } catch (err) {
    if (err?.code === 11000) return false; // already sent
    throw err;
  }
}

/** Who receives workspace-level money alerts: owner, admins and finance. */
async function alertRecipients(workspaceId) {
  const members = await Membership.find({ workspaceId, role: { $in: ['owner', 'admin', 'finance'] } }, { userId: 1 }).lean();
  return members.map((m) => m.userId);
}

export async function checkAlerts(workspace) {
  const recipients = await alertRecipients(workspace._id);
  const created = [];

  // 1. Budgets
  const budgets = await budgetsWithProgress(workspace);
  for (const b of budgets) {
    // Highest threshold crossed only, so jumping from 50% to 120% sends one alert.
    const crossed = BUDGET_THRESHOLDS.filter((t) => b.percentUsed >= t).at(-1);
    if (!crossed) continue;
    const isNew = await claimAlert({ workspaceId: workspace._id, kind: 'budget', budgetId: b.id, threshold: crossed, periodStart: b.periodStart });
    if (!isNew) continue;
    // Mark lower thresholds as sent too.
    for (const t of BUDGET_THRESHOLDS.filter((x) => x < crossed)) {
      await claimAlert({ workspaceId: workspace._id, kind: 'budget', budgetId: b.id, threshold: t, periodStart: b.periodStart });
    }
    const label = b.categoryName ?? 'Overall';
    const alert =
      crossed >= 100
        ? { type: 'budget_exceeded', title: `${label} ${b.period} budget exceeded`, body: `You've spent ${formatGBP(b.spent)} of ${formatGBP(b.available ?? b.amount)} (${b.percentUsed}%).` }
        : { type: 'budget_warning', title: `${label} ${b.period} budget at ${b.percentUsed}%`, body: `You've spent ${formatGBP(b.spent)} of ${formatGBP(b.available ?? b.amount)}. ${formatGBP(b.remaining)} left.` };
    await notify(workspace._id, recipients, { ...alert, link: '/budgets' });
    created.push(alert.type);
  }

  // 2. Expenses vs income for the financial month
  const { start, end } = periodRange('monthly', workspace);
  const totals = await Transaction.aggregate([
    { $match: { ...countedFilter(workspace._id), type: { $in: ['income', 'expense'] }, date: { $gte: start, $lt: end } } },
    { $group: { _id: '$type', total: { $sum: '$amount' } } },
  ]);
  const income = totals.find((t) => t._id === 'income')?.total ?? 0;
  const expenses = totals.find((t) => t._id === 'expense')?.total ?? 0;
  if (expenses > 0) {
    // No income recorded yet but money spent counts as over 100%.
    const percent = income > 0 ? (expenses / income) * 100 : Infinity;
    const crossed = INCOME_THRESHOLDS.filter((t) => percent >= t).at(-1);
    if (crossed && (await claimAlert({ workspaceId: workspace._id, kind: 'income', budgetId: null, threshold: crossed, periodStart: start }))) {
      for (const t of INCOME_THRESHOLDS.filter((x) => x < crossed)) {
        await claimAlert({ workspaceId: workspace._id, kind: 'income', budgetId: null, threshold: t, periodStart: start });
      }
      const alert =
        crossed >= 100
          ? { type: 'income_exceeded', title: 'Spending is more than your income this month', body: `Expenses ${formatGBP(expenses)} vs income ${formatGBP(income)}.` }
          : { type: 'income_warning', title: `You've spent ${Math.round(percent)}% of this month's income`, body: `Expenses ${formatGBP(expenses)} vs income ${formatGBP(income)}.` };
      await notify(workspace._id, recipients, { ...alert, link: '/dashboard' });
      created.push(alert.type);
    }
  }

  return created;
}

/**
 * "Single expense above a user-set amount" (scope §10, off by default). Tells each
 * member who switched it on and can see the expense, using their own threshold.
 */
export async function checkLargeExpense(workspace, tx) {
  if (tx.type !== 'expense' || tx.amount <= 0 || tx.status !== 'approved') return;
  const members = await Membership.find({ workspaceId: workspace._id }, { userId: 1, role: 1 }).lean();
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) } }, { notificationPrefs: 1 }).lean();
  const roleOf = new Map(members.map((m) => [String(m.userId), m.role]));
  const seesAll = (uid) => workspace.type === 'individual' || ['owner', 'admin', 'finance', 'auditor'].includes(roleOf.get(String(uid)));
  for (const u of users) {
    const p = resolvePrefs(u).large_expense;
    if (!(p.inApp || p.email) || tx.amount < (p.threshold ?? 50000)) continue;
    if (!seesAll(u._id) && String(u._id) !== String(tx.createdBy)) continue;
    await notify(workspace._id, [u._id], {
      type: 'large_expense',
      title: `Large expense: ${formatGBP(tx.amount)}${tx.note ? ` — ${tx.note}` : ''}`,
      body: `Above your ${formatGBP(p.threshold ?? 50000)} alert amount.`,
      link: '/transactions',
    });
  }
}
