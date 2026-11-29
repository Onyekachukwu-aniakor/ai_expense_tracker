import { RecurringRule, Transaction } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { checkAlerts, checkLargeExpense } from '../services/alert.service.js';
import { audit } from '../services/audit.service.js';
import { formatGBP } from '../utils/money.js';
import { approveItem, FINAL_APPROVER_ROLES, rejectItem, returnItem } from '../services/approval.service.js';
import { budgetsWithProgress } from '../services/budget.service.js';
import { postDueRules } from '../services/recurring.service.js';

const POPULATE = [
  { path: 'createdBy', select: 'firstName lastName email' },
  { path: 'categoryId', select: 'name color' },
  { path: 'costCentreId', select: 'name' },
  { path: 'accountId', select: 'name' },
];

/** What the signed-in user can act on: their reports' items at step 1, everything at step 2 if Finance/Owner. */
function inboxFilter(req) {
  const me = req.user._id;
  const or = [{ status: 'pending_manager', currentApproverId: me }];
  if (FINAL_APPROVER_ROLES.includes(req.membership.role)) or.push({ status: 'pending_finance', createdBy: { $ne: me } });
  return { workspaceId: req.workspace._id, $or: or };
}

const workingDaysSince = (date) => {
  if (!date) return 0;
  let days = 0;
  const d = new Date(date);
  const now = new Date();
  while (d < now) {
    d.setDate(d.getDate() + 1);
    if (d <= now && d.getDay() !== 0 && d.getDay() !== 6) days++;
  }
  return days;
};

// GET /api/w/:workspaceId/approvals
export async function getInbox(req, res) {
  const filter = inboxFilter(req);
  const [txs, rules] = await Promise.all([
    Transaction.find({ ...filter, deletedAt: null }).sort({ submittedAt: 1 }).populate(POPULATE),
    RecurringRule.find(filter).sort({ submittedAt: 1 }).populate(POPULATE),
  ]);

  // Budget impact (scope §6.8): what's left in the category's and the overall budget after approving.
  const budgets = await budgetsWithProgress(req.workspace);
  const impactFor = (item) => {
    const catId = String(item.categoryId?._id ?? item.categoryId ?? '');
    const pick = (b) => ({ name: b.categoryName ?? 'Overall', period: b.period, amount: b.amount, remaining: b.remaining, after: b.remaining - item.amount });
    return [
      ...budgets.filter((b) => b.categoryId && String(b.categoryId) === catId).map(pick),
      ...budgets.filter((b) => !b.categoryId && !b.costCentreId).map(pick),
    ];
  };

  const shape = (kind) => (doc) => {
    const json = doc.toJSON();
    return {
      ...json,
      kind,
      step: doc.status === 'pending_manager' ? 'manager' : 'finance',
      waitingDays: workingDaysSince(doc.submittedAt),
      overdue: workingDaysSince(doc.submittedAt) >= (req.workspace.approvalSettings?.reminderDays ?? 3),
      needsAccount: doc.status === 'pending_finance' && doc.type === 'expense' && doc.paidBy !== 'personal' && !doc.accountId,
      budgetImpact: impactFor(doc),
    };
  };

  const items = [...txs.map(shape('transaction')), ...rules.map(shape('recurring'))].sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
  res.json({
    items,
    counts: { manager: items.filter((i) => i.step === 'manager').length, finance: items.filter((i) => i.step === 'finance').length },
  });
}

/** Finds a pending expense or recurring rule by id in this workspace. */
async function findItem(req, id) {
  const tx = await Transaction.findOne({ _id: id, workspaceId: req.workspace._id, deletedAt: null });
  if (tx) return tx;
  const rule = await RecurringRule.findOne({ _id: id, workspaceId: req.workspace._id });
  if (rule) return rule;
  throw notFound('Item');
}

const label = (doc) => `${doc.constructor.modelName === 'RecurringRule' ? 'recurring expense' : 'expense'} ${formatGBP(doc.amount)}${doc.note ? ` "${doc.note}"` : ''}`;
const logAction = (req, doc, action, comment) =>
  audit(req, {
    action: `approval.${action}`,
    entity: doc.constructor.modelName === 'RecurringRule' ? 'recurring' : 'transaction',
    entityId: doc._id,
    summary: `${{ approve: 'Approved', return: 'Returned', reject: 'Rejected' }[action]} ${label(doc)}${comment ? `: ${comment}` : ''}`,
  });

async function afterApproval(req, doc, final) {
  if (!final) return [];
  if (doc.constructor.modelName === 'RecurringRule') {
    await postDueRules({ workspaceId: req.workspace._id });
    return [];
  }
  await checkLargeExpense(req.workspace, doc);
  return checkAlerts(req.workspace);
}

// POST /api/w/:workspaceId/approvals/:itemId/approve   body: { accountId?, comment? }
export async function approve(req, res) {
  const doc = await findItem(req, req.params.itemId);
  const { final } = await approveItem(doc, req, req.body);
  await logAction(req, doc, 'approve', req.body.comment);
  const alertsTriggered = await afterApproval(req, doc, final);
  res.json({ item: doc, final, alertsTriggered });
}

// POST /api/w/:workspaceId/approvals/:itemId/return   body: { comment }
export async function returnForChanges(req, res) {
  const doc = await findItem(req, req.params.itemId);
  await returnItem(doc, req, req.body.comment);
  await logAction(req, doc, 'return', req.body.comment);
  res.json({ item: doc });
}

// POST /api/w/:workspaceId/approvals/:itemId/reject   body: { comment }
export async function reject(req, res) {
  const doc = await findItem(req, req.params.itemId);
  await rejectItem(doc, req, req.body.comment);
  await logAction(req, doc, 'reject', req.body.comment);
  res.json({ item: doc });
}

// POST /api/w/:workspaceId/approvals/bulk-approve   body: { ids: [...], accountId? }
// Items that can't be approved (e.g. a Company-paid expense with no account given) are skipped with a reason.
export async function bulkApprove(req, res) {
  const approved = [];
  const skipped = [];
  let anyFinal = false;
  for (const id of req.body.ids) {
    try {
      const doc = await findItem(req, id);
      const { final } = await approveItem(doc, req, { accountId: req.body.accountId });
      await logAction(req, doc, 'approve');
      if (final && doc.constructor.modelName === 'Transaction') await checkLargeExpense(req.workspace, doc);
      if (final && doc.constructor.modelName === 'RecurringRule') await postDueRules({ workspaceId: req.workspace._id });
      anyFinal ||= final;
      approved.push(id);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      skipped.push({ id, reason: err.message });
    }
  }
  const alertsTriggered = anyFinal ? await checkAlerts(req.workspace) : [];
  res.json({ approved, skipped, alertsTriggered });
}
