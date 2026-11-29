import { DateTime } from 'luxon';
import { Account, Notification, RecurringRule, Transaction } from '../models/index.js';
import { seesEverything } from '../middleware/workspace.js';
import { accountBalances, countedFilter } from '../services/balance.service.js';
import { budgetsWithProgress } from '../services/budget.service.js';
import { monthlyAmount, postDueRules, upcomingOccurrences } from '../services/recurring.service.js';
import { bucketKey, bucketKeys, periodRange } from '../utils/period.js';

const gaugeStatus = (percent) => (percent >= 100 ? 'red' : percent >= 80 ? 'amber' : 'green');

// GET /api/w/:workspaceId/dashboard?from=2026-11-01&to=2026-11-30
// Without from/to: the current financial month. Everything is role-filtered (scope §7).
export async function getDashboard(req, res) {
  const ws = req.workspace;
  const zone = ws.timezone;
  const full = seesEverything(req);
  await postDueRules({ workspaceId: ws._id }); // catch up recurring items before totalling

  let start;
  let end;
  if (req.valid.query.from || req.valid.query.to) {
    const month = periodRange('monthly', ws);
    const toLocalDay = (d) => DateTime.fromJSDate(d, { zone: 'utc' }).setZone(zone, { keepLocalTime: true }).startOf('day');
    start = req.valid.query.from ? toLocalDay(req.valid.query.from).toJSDate() : month.start;
    end = req.valid.query.to ? toLocalDay(req.valid.query.to).plus({ days: 1 }).toJSDate() : month.end;
  } else {
    ({ start, end } = periodRange('monthly', ws));
  }

  const base = countedFilter(ws._id);
  if (!full) base.createdBy = req.user._id;
  const inRange = { ...base, date: { $gte: start, $lt: end } };

  // Totals for the range
  const totalsRows = await Transaction.aggregate([
    { $match: { ...inRange, type: { $in: ['income', 'expense'] } } },
    { $group: { _id: '$type', total: { $sum: '$amount' } } },
  ]);
  const income = totalsRows.find((r) => r._id === 'income')?.total ?? 0;
  const expenses = totalsRows.find((r) => r._id === 'expense')?.total ?? 0;

  let totalBalance = null;
  if (full) {
    const [balances, accounts] = await Promise.all([accountBalances(ws._id), Account.find({ workspaceId: ws._id, archived: false }, { _id: 1 }).lean()]);
    totalBalance = accounts.reduce((sum, a) => sum + (balances.get(String(a._id)) ?? 0), 0);
  }

  // Pie chart: expenses by category
  const byCategoryRows = await Transaction.aggregate([
    { $match: { ...inRange, type: 'expense' } },
    { $group: { _id: '$categoryId', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
    { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
    { $sort: { total: -1 } },
  ]);
  const byCategory = byCategoryRows.map((r) => ({
    categoryId: r._id,
    name: r.category?.name ?? 'Uncategorised',
    color: r.category?.color ?? '#94a3b8',
    total: r.total,
    count: r.count,
    percent: expenses ? Math.round((r.total / expenses) * 1000) / 10 : 0,
  }));

  // Bar chart: income vs expenses over time (by day up to ~2 months, else by month)
  const days = (end - start) / 86_400_000;
  const granularity = days <= 62 ? 'day' : 'month';
  const seriesTx = await Transaction.find({ ...inRange, type: { $in: ['income', 'expense'] } }, { type: 1, amount: 1, date: 1 }).lean();
  const series = new Map(bucketKeys(start, end, granularity, zone).map((k) => [k, { key: k, income: 0, expenses: 0 }]));
  for (const t of seriesTx) {
    const row = series.get(bucketKey(t.date, granularity, zone));
    if (row) row[t.type === 'income' ? 'income' : 'expenses'] += t.amount;
  }

  // Line chart: spending for the last 6 calendar months
  const trendStart = DateTime.now().setZone(zone).startOf('month').minus({ months: 5 });
  const trendTx = await Transaction.find({ ...base, type: 'expense', date: { $gte: trendStart.toJSDate() } }, { amount: 1, date: 1 }).lean();
  const trend = new Map(bucketKeys(trendStart.toJSDate(), trendStart.plus({ months: 6 }).toJSDate(), 'month', zone).map((k) => [k, { month: k, expenses: 0 }]));
  for (const t of trendTx) {
    const row = trend.get(bucketKey(t.date, 'month', zone));
    if (row) row.expenses += t.amount;
  }

  // Budgets: overall monthly budget drives the gauge; category budgets get progress bars
  const budgetFilter = full ? {} : { costCentreId: req.membership.defaultCostCentreId ?? { $exists: false } };
  const budgets = await budgetsWithProgress(ws, budgetFilter);
  const overall = budgets.find((b) => !b.categoryId && b.period === 'monthly') ?? budgets.find((b) => !b.categoryId) ?? null;
  const gauge = overall
    ? { budgetId: overall.id, period: overall.period, amount: overall.amount, spent: overall.spent, remaining: overall.remaining, percentUsed: overall.percentUsed, status: gaugeStatus(overall.percentUsed) }
    : null;

  const recent = await Transaction.find(base)
    .sort({ date: -1, _id: -1 })
    .limit(10)
    .populate([
      { path: 'categoryId', select: 'name color icon' },
      { path: 'accountId', select: 'name' },
      { path: 'toAccountId', select: 'name' },
    ]);

  // Company: pending expenses shown separately as "committed" (scope §6.8).
  const pendingMatch = { workspaceId: ws._id, deletedAt: null, type: 'expense', status: { $in: ['pending_manager', 'pending_finance'] } };
  if (!full) pendingMatch.createdBy = req.user._id;
  const [committedRow] =
    ws.type === 'company' ? await Transaction.aggregate([{ $match: pendingMatch }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]) : [];

  const ruleFilter = { workspaceId: ws._id, status: 'approved', paused: false, nextRunAt: { $ne: null } };
  if (!full) ruleFilter.createdBy = req.user._id;
  const rules = await RecurringRule.find(ruleFilter).populate([
    { path: 'categoryId', select: 'name color' },
    { path: 'accountId', select: 'name' },
  ]);
  const upcomingBills = upcomingOccurrences(
    rules.filter((r) => r.type === 'expense'),
    zone,
    7,
  );
  const monthlyRecurringExpenses = rules.filter((r) => r.type === 'expense').reduce((s, r) => s + monthlyAmount(r), 0);

  const unreadNotifications = await Notification.countDocuments({ workspaceId: ws._id, userId: req.user._id, readAt: null });

  res.json({
    workspace: { id: ws._id, name: ws.name, type: ws.type },
    greeting: `Welcome, ${req.user.firstName}`,
    range: { from: start, to: end, granularity },
    cards: {
      totalBalance, // null when the role can't see balances
      totalIncome: full ? income : null,
      totalExpenses: expenses,
      net: full ? income - expenses : null,
      monthlyRecurringExpenses,
      committed: committedRow?.total ?? 0,
      committedCount: committedRow?.count ?? 0,
      budgetRemaining: overall?.remaining ?? null,
    },
    gauge,
    charts: {
      expensesByCategory: byCategory,
      incomeVsExpenses: [...series.values()],
      monthlyTrend: [...trend.values()],
    },
    categoryBudgets: budgets.filter((b) => b.categoryId),
    recentTransactions: recent,
    upcomingBills,
    unreadNotifications,
  });
}
