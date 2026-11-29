import { Account, RecurringRule } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { isIndividual, MANAGES_MONEY, seesEverything } from '../middleware/workspace.js';
import { PENDING, submitForApproval, timelineFor, withdrawItem } from '../services/approval.service.js';
import { computeNextRun, firstIndexFrom, localDay, monthlyAmount, postDueRules, upcomingOccurrences } from '../services/recurring.service.js';
import { checkCategory, checkCostCentre, defaultAccountId } from './transaction.controller.js';

const POPULATE = [
  { path: 'categoryId', select: 'name color' },
  { path: 'accountId', select: 'name' },
  { path: 'toAccountId', select: 'name' },
  { path: 'costCentreId', select: 'name' },
  { path: 'createdBy', select: 'firstName lastName' },
];

const canManageMoney = (req) => isIndividual(req) || MANAGES_MONEY.includes(req.membership.role);
const isMine = (req, rule) => String(rule.createdBy?._id ?? rule.createdBy) === String(req.user._id);
const needsApproval = (req, type) => !isIndividual(req) && type === 'expense';

function visibility(req) {
  const me = req.user._id;
  return seesEverything(req) ? { $or: [{ createdBy: me }, { status: { $ne: 'draft' } }] } : { createdBy: me };
}

async function findRule(req) {
  const rule = await RecurringRule.findOne({ _id: req.params.ruleId, workspaceId: req.workspace._id, ...visibility(req) });
  if (!rule) throw notFound('Recurring rule');
  return rule;
}

/** Same edit rules as expenses: company expense rules can be changed by their creator, or by Finance/Admin/Owner. */
function assertCanModify(req, rule) {
  if (isIndividual(req) || isMine(req, rule) || canManageMoney(req)) return;
  throw new HttpError(403, 'You can only change your own recurring items');
}

async function checkAccount(req, id, label = 'Account') {
  const a = await Account.findOne({ _id: id, workspaceId: req.workspace._id, archived: false });
  if (!a) throw new HttpError(400, `${label} not found in this workspace`);
  return a._id;
}

// GET /api/w/:workspaceId/recurring   → rules, upcoming occurrences (30 days) and the monthly total
export async function listRules(req, res) {
  await postDueRules({ workspaceId: req.workspace._id }); // catch up anything due
  const rules = await RecurringRule.find({ workspaceId: req.workspace._id, ...visibility(req) }).sort({ nextRunAt: 1, createdAt: -1 }).populate(POPULATE);
  const days = Math.min(Number(req.query.days) || 30, 90);
  const active = rules.filter((r) => r.status === 'approved' && !r.paused && r.nextRunAt);
  res.json({
    rules,
    upcoming: upcomingOccurrences(active, req.workspace.timezone, days),
    monthlyExpenses: active.filter((r) => r.type === 'expense').reduce((s, r) => s + monthlyAmount(r), 0),
    monthlyIncome: active.filter((r) => r.type === 'income').reduce((s, r) => s + monthlyAmount(r), 0),
  });
}

// POST /api/w/:workspaceId/recurring
export async function createRule(req, res) {
  const b = req.body;
  const zone = req.workspace.timezone;
  if ((b.type === 'income' || b.type === 'transfer') && !canManageMoney(req)) {
    throw new HttpError(403, `Only Finance, Admin or the Owner can set up recurring ${b.type === 'income' ? 'income' : 'transfers'}`);
  }

  const data = {
    workspaceId: req.workspace._id,
    createdBy: req.user._id,
    type: b.type,
    amount: b.amount,
    note: b.note ?? '',
    frequency: b.frequency,
    interval: b.interval ?? 1,
    startDate: localDay(b.startDate, zone),
    endDate: b.endDate ? localDay(b.endDate, zone) : null,
    maxOccurrences: b.maxOccurrences ?? null,
    status: needsApproval(req, b.type) ? 'draft' : 'approved',
    approvedAt: needsApproval(req, b.type) ? null : new Date(),
  };
  if (data.endDate && data.endDate < data.startDate) throw new HttpError(400, 'The end date must be after the start date');

  if (b.type === 'transfer') {
    if (b.accountId === b.toAccountId) throw new HttpError(400, 'Choose two different accounts');
    data.accountId = await checkAccount(req, b.accountId, 'From account');
    data.toAccountId = await checkAccount(req, b.toAccountId, 'To account');
  } else {
    if (b.categoryId) data.categoryId = (await checkCategory(req, b.categoryId, b.type))._id;
    if (b.type === 'expense' && !b.categoryId) throw new HttpError(400, 'Choose a category');
    const company = !isIndividual(req);
    if (company) {
      const cc = b.costCentreId === undefined ? req.membership.defaultCostCentreId : b.costCentreId;
      if (cc) data.costCentreId = (await checkCostCentre(req, cc))._id;
      if (b.type === 'expense') data.paidBy = b.paidBy ?? 'company';
    }
    if (data.paidBy !== 'personal') {
      if (b.accountId) {
        if (company && !canManageMoney(req)) throw new HttpError(403, 'Only Finance can assign company accounts');
        data.accountId = await checkAccount(req, b.accountId);
      } else if (!company || b.type === 'income') {
        data.accountId = await defaultAccountId(req);
      }
    }
  }

  const rule = new RecurringRule(data);
  rule.nextRunAt = computeNextRun(rule, zone);
  await rule.save();

  let autoApproved = false;
  if (rule.status === 'draft' && b.submit !== false) ({ autoApproved } = await submitForApproval(rule, req.workspace, req.user._id));
  const { posted } = rule.status === 'approved' ? await postDueRules({ workspaceId: req.workspace._id }) : { posted: 0 };

  const fresh = await RecurringRule.findById(rule._id).populate(POPULATE);
  res.status(201).json({ rule: fresh, posted, autoApproved });
}

// PATCH /api/w/:workspaceId/recurring/:ruleId
// Changing the amount or category of an approved company expense rule sends it back for approval (scope §6.5).
export async function updateRule(req, res) {
  const rule = await findRule(req);
  assertCanModify(req, rule);
  const b = req.body;
  const zone = req.workspace.timezone;
  if (PENDING.includes(rule.status)) throw new HttpError(409, 'This is waiting for approval. Withdraw it first to make changes.', { code: 'PENDING_APPROVAL' });

  const reApprove =
    needsApproval(req, rule.type) &&
    rule.status === 'approved' &&
    ((b.amount != null && b.amount !== rule.amount) || (b.categoryId && String(b.categoryId) !== String(rule.categoryId)));

  if (b.categoryId) rule.categoryId = (await checkCategory(req, b.categoryId, rule.type))._id;
  if (b.costCentreId !== undefined) rule.costCentreId = b.costCentreId ? (await checkCostCentre(req, b.costCentreId))._id : null;
  if (b.accountId) {
    if (!isIndividual(req) && !canManageMoney(req)) throw new HttpError(403, 'Only Finance can assign company accounts');
    rule.accountId = await checkAccount(req, b.accountId);
  }
  if (b.amount != null) rule.amount = b.amount;
  if (b.note !== undefined) rule.note = b.note;
  if (b.endDate !== undefined) rule.endDate = b.endDate ? localDay(b.endDate, zone) : null;
  if (b.maxOccurrences !== undefined) rule.maxOccurrences = b.maxOccurrences;
  rule.nextRunAt = computeNextRun(rule, zone);

  let autoApproved = false;
  if (reApprove) {
    rule.status = 'draft';
    rule.approvedAt = null;
    await rule.save();
    ({ autoApproved } = await submitForApproval(rule, req.workspace, req.user._id));
  } else {
    await rule.save();
    if ((b.submit || reApprove) && ['draft', 'returned'].includes(rule.status)) ({ autoApproved } = await submitForApproval(rule, req.workspace, req.user._id));
  }
  if (rule.status === 'approved') await postDueRules({ workspaceId: req.workspace._id });
  res.json({ rule: await RecurringRule.findById(rule._id).populate(POPULATE), sentForApproval: reApprove && !autoApproved, autoApproved });
}

// POST /api/w/:workspaceId/recurring/:ruleId/pause   body: { paused: true|false }
// Resuming continues from the next future date; missed dates while paused are not posted.
export async function pauseRule(req, res) {
  const rule = await findRule(req);
  assertCanModify(req, rule);
  const zone = req.workspace.timezone;
  rule.paused = !!req.body.paused;
  if (!rule.paused) {
    rule.nextIndex = firstIndexFrom(rule, new Date(), zone);
    rule.nextRunAt = computeNextRun(rule, zone);
  }
  await rule.save();
  res.json({ rule: await RecurringRule.findById(rule._id).populate(POPULATE) });
}

// POST /api/w/:workspaceId/recurring/:ruleId/skip   → skips the next occurrence only
export async function skipNext(req, res) {
  const rule = await findRule(req);
  assertCanModify(req, rule);
  if (!rule.nextRunAt) throw new HttpError(409, 'This series has ended');
  rule.nextIndex += 1;
  rule.nextRunAt = computeNextRun(rule, req.workspace.timezone);
  await rule.save();
  res.json({ rule: await RecurringRule.findById(rule._id).populate(POPULATE) });
}

// DELETE /api/w/:workspaceId/recurring/:ruleId   → stops the series; posted transactions stay
export async function deleteRule(req, res) {
  const rule = await findRule(req);
  assertCanModify(req, rule);
  await rule.deleteOne();
  res.json({ message: 'Recurring series stopped', id: rule._id });
}

// POST /api/w/:workspaceId/recurring/:ruleId/submit
export async function submitRule(req, res) {
  const rule = await findRule(req);
  if (!isMine(req, rule)) throw new HttpError(403, 'Only the person who created this can submit it');
  const { autoApproved } = await submitForApproval(rule, req.workspace, req.user._id);
  if (rule.status === 'approved') await postDueRules({ workspaceId: req.workspace._id });
  res.json({ rule: await RecurringRule.findById(rule._id).populate(POPULATE), autoApproved });
}

// POST /api/w/:workspaceId/recurring/:ruleId/withdraw
export async function withdrawRule(req, res) {
  const rule = await findRule(req);
  await withdrawItem(rule, req);
  res.json({ rule: await RecurringRule.findById(rule._id).populate(POPULATE) });
}

// GET /api/w/:workspaceId/recurring/:ruleId/timeline
export async function ruleTimeline(req, res) {
  const rule = await findRule(req);
  res.json({ timeline: await timelineFor({ recurringRuleId: rule._id }), status: rule.status });
}
