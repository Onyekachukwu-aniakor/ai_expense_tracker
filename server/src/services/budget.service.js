import { Budget, Category, CostCentre, Transaction } from '../models/index.js';
import { periodRange } from '../utils/period.js';
import { countedFilter } from './balance.service.js';

/** IDs of a category and its subcategories (a category budget covers both). */
async function categoryWithChildren(workspaceId, categoryId) {
  const children = await Category.find({ workspaceId, parentId: categoryId }, { _id: 1 }).lean();
  return [categoryId, ...children.map((c) => c._id)];
}

/** Sum of approved expenses in [start, end), optionally for some categories. */
export async function sumExpenses(workspaceId, { start, end, categoryIds, costCentreId, createdBy } = {}) {
  const match = { ...countedFilter(workspaceId), type: 'expense', date: { $gte: start, $lt: end } };
  if (categoryIds) match.categoryId = { $in: categoryIds };
  if (costCentreId) match.costCentreId = costCentreId;
  if (createdBy) match.createdBy = createdBy;
  const [row] = await Transaction.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  return row?.total ?? 0;
}

/**
 * Rollover (scope §6.6): unspent budget carries into the next period. Walks
 * forward from the earliest period since the budget started (at most 12 back);
 * each period's carry = max(0, amount + previous carry − spent).
 */
async function rolloverCarry(b, workspace, currentStart, filter) {
  if (!b.rollover) return 0;
  const origin = new Date(b.startDate ?? b.createdAt ?? currentStart);
  const periods = [];
  let cursor = currentStart;
  for (let i = 0; i < 12; i++) {
    const r = periodRange(b.period, workspace, new Date(cursor.getTime() - 1));
    if (r.end <= origin) break;
    periods.unshift(r);
    cursor = r.start;
  }
  let carry = 0;
  for (const r of periods) {
    const spent = await sumExpenses(workspace._id, { start: r.start, end: r.end, ...filter });
    carry = Math.max(0, b.amount + carry - spent);
  }
  return carry;
}

/** Adds spent / remaining / percentUsed (and any rollover) for the current period to a budget. */
export async function withProgress(budget, workspace, ref = new Date()) {
  const b = typeof budget.toJSON === 'function' ? budget.toJSON() : { ...budget, id: budget._id };
  const { start, end } = periodRange(b.period, workspace, ref);
  const categoryIds = b.categoryId ? await categoryWithChildren(workspace._id, b.categoryId) : undefined;
  const category = b.categoryId ? await Category.findById(b.categoryId, { name: 1 }).lean() : null;
  const costCentre = b.costCentreId ? await CostCentre.findById(b.costCentreId, { name: 1 }).lean() : null;
  const spent = await sumExpenses(workspace._id, { start, end, categoryIds, costCentreId: b.costCentreId });
  const rolledOver = await rolloverCarry(b, workspace, start, { categoryIds, costCentreId: b.costCentreId });
  const available = b.amount + rolledOver;
  return {
    ...b,
    categoryName: category?.name ?? null,
    costCentreName: costCentre?.name ?? null,
    periodStart: start,
    periodEnd: end,
    spent,
    rolledOver,
    available, // amount + rolled-over unspent budget
    remaining: available - spent,
    percentUsed: Math.round((spent / available) * 1000) / 10, // one decimal place
  };
}

export async function budgetsWithProgress(workspace, filter = {}) {
  const budgets = await Budget.find({ workspaceId: workspace._id, ...filter }).sort({ createdAt: 1 });
  return Promise.all(budgets.map((b) => withProgress(b, workspace)));
}
