import { audit, pick } from '../services/audit.service.js';
import { formatGBP } from '../utils/money.js';
import { Budget, Category, CostCentre } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { seesEverything } from '../middleware/workspace.js';
import { budgetsWithProgress, withProgress } from '../services/budget.service.js';
import { checkAlerts } from '../services/alert.service.js';

async function findBudget(req) {
  const budget = await Budget.findOne({ _id: req.params.budgetId, workspaceId: req.workspace._id });
  if (!budget) throw notFound('Budget');
  return budget;
}

async function assertUnique(req, { categoryId = null, costCentreId = null, period }, excludeId) {
  const filter = { workspaceId: req.workspace._id, categoryId, period, costCentreId };
  if (excludeId) filter._id = { $ne: excludeId };
  if (await Budget.exists(filter)) {
    throw new HttpError(409, `A ${period} budget for this ${categoryId ? 'category' : 'workspace'} already exists`, { code: 'BUDGET_EXISTS' });
  }
}

// GET /api/w/:workspaceId/budgets
export async function listBudgets(req, res) {
  // Company Members see only their cost centre's budgets (scope §4).
  const filter = seesEverything(req) ? {} : { costCentreId: req.membership.defaultCostCentreId ?? { $exists: false } };
  res.json({ budgets: await budgetsWithProgress(req.workspace, filter) });
}

// POST /api/w/:workspaceId/budgets
export async function createBudget(req, res) {
  const { categoryId = null, costCentreId = null, period, amount, rollover } = req.body;
  if (costCentreId && !(await CostCentre.exists({ _id: costCentreId, workspaceId: req.workspace._id }))) {
    throw new HttpError(400, 'Cost centre not found in this workspace');
  }
  if (categoryId) {
    const category = await Category.findOne({ _id: categoryId, workspaceId: req.workspace._id });
    if (!category) throw new HttpError(400, 'Category not found in this workspace');
    if (category.type !== 'expense') throw new HttpError(400, 'Budgets can only be set on expense categories');
  }
  await assertUnique(req, { categoryId, costCentreId, period });
  const budget = await Budget.create({ workspaceId: req.workspace._id, categoryId, costCentreId, period, amount, rollover });
  await audit(req, { action: 'budget.create', entity: 'budget', entityId: budget._id, summary: `Set a ${period} budget of ${formatGBP(amount)}`, after: pick(budget, ['categoryId', 'costCentreId', 'period', 'amount', 'rollover']) });
  const alertsTriggered = await checkAlerts(req.workspace);
  res.status(201).json({ budget: await withProgress(budget, req.workspace), alertsTriggered });
}

// GET /api/w/:workspaceId/budgets/:budgetId
export async function getBudget(req, res) {
  const budget = await findBudget(req);
  if (!seesEverything(req) && String(budget.costCentreId) !== String(req.membership.defaultCostCentreId)) throw notFound('Budget');
  res.json({ budget: await withProgress(budget, req.workspace) });
}

// PATCH /api/w/:workspaceId/budgets/:budgetId
export async function updateBudget(req, res) {
  const budget = await findBudget(req);
  if (req.body.period && req.body.period !== budget.period) {
    await assertUnique(req, { categoryId: budget.categoryId, costCentreId: budget.costCentreId, period: req.body.period }, budget._id);
  }
  const before = pick(budget, ['period', 'amount', 'rollover']);
  Object.assign(budget, req.body);
  await budget.save();
  await audit(req, { action: 'budget.update', entity: 'budget', entityId: budget._id, summary: `Changed a ${budget.period} budget to ${formatGBP(budget.amount)}`, before, after: pick(budget, ['period', 'amount', 'rollover']) });
  const alertsTriggered = await checkAlerts(req.workspace);
  res.json({ budget: await withProgress(budget, req.workspace), alertsTriggered });
}

// DELETE /api/w/:workspaceId/budgets/:budgetId
export async function deleteBudget(req, res) {
  const budget = await findBudget(req);
  await budget.deleteOne();
  await audit(req, { action: 'budget.delete', entity: 'budget', entityId: budget._id, summary: `Deleted a ${budget.period} budget of ${formatGBP(budget.amount)}`, before: pick(budget, ['categoryId', 'costCentreId', 'period', 'amount']) });
  res.json({ message: 'Budget deleted', id: budget._id });
}
