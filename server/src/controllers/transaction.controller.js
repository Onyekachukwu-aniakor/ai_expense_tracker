import { DateTime } from 'luxon';
import { Account, Category, CostCentre, Membership, Transaction, Upload } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { isIndividual, MANAGES_MONEY, seesEverything } from '../middleware/workspace.js';
import { checkAlerts, checkLargeExpense } from '../services/alert.service.js';
import { audit, pick } from '../services/audit.service.js';
import { PENDING, submitForApproval, timelineFor, withdrawItem } from '../services/approval.service.js';
import { notify } from '../services/notify.service.js';
import { formatGBP } from '../utils/money.js';

export const POPULATE = [
  { path: 'categoryId', select: 'name color icon type' },
  { path: 'accountId', select: 'name type' },
  { path: 'toAccountId', select: 'name type' },
  { path: 'costCentreId', select: 'name' },
  { path: 'createdBy', select: 'firstName lastName' },
  { path: 'reversalOf', select: 'note amount date' },
];

const AUDIT_FIELDS = ['type', 'amount', 'date', 'note', 'categoryId', 'accountId', 'status', 'paidBy'];
const describeTx = (tx) => `${tx.type} ${formatGBP(Math.abs(tx.amount))}${tx.note ? ` "${tx.note}"` : ''}`;

/** Receipt from an upload id: must be a receipt uploaded to this workspace (by this user, or Finance). */
async function receiptFrom(req, receipt) {
  if (receipt === null) return null;
  if (!receipt) return undefined;
  const upload = await Upload.findOne({ _id: receipt.uploadId, workspaceId: req.workspace._id, kind: 'receipt' });
  if (!upload) throw new HttpError(400, 'Receipt not found. Upload it again.');
  if (String(upload.uploadedBy) !== String(req.user._id) && !canManageMoney(req)) throw new HttpError(403, 'You can only attach receipts you uploaded');
  return { uploadId: upload._id, format: upload.format, contentType: upload.contentType };
}

/** Company rule (scope §6.8): a receipt is required above approvalSettings.receiptRequiredAbove (default £25). */
export function assertReceipt(workspace, { amount, receipt, type }) {
  if (workspace.type !== 'company' || type !== 'expense') return;
  const limit = workspace.approvalSettings?.receiptRequiredAbove;
  if (limit != null && amount > limit && !receipt?.uploadId) {
    throw new HttpError(400, `A receipt is required for expenses over ${formatGBP(limit)}. Attach one, or save it as a draft.`, {
      code: 'RECEIPT_REQUIRED',
      details: [{ field: 'body.receipt', message: `Attach a receipt (required over ${formatGBP(limit)})` }],
    });
  }
}

const canManageMoney = (req) => isIndividual(req) || MANAGES_MONEY.includes(req.membership.role);
const isMine = (req, tx) => String(tx.createdBy?._id ?? tx.createdBy) === String(req.user._id);
/** Company expenses go through approval; everything else is approved straight away. */
const needsApproval = (req, type) => !isIndividual(req) && type === 'expense';

export async function directReportIds(req) {
  const rows = await Membership.find({ workspaceId: req.workspace._id, lineManagerId: req.user._id }, { userId: 1 }).lean();
  return rows.map((r) => r.userId);
}

/**
 * Visibility (scope §4), applied in the query:
 * - Admin/Finance/Auditor/Owner: everything except other people's drafts.
 * - Members: their own; line managers also their direct reports' (not drafts).
 */
export async function visibilityConditions(req) {
  const me = req.user._id;
  if (seesEverything(req)) return [{ $or: [{ createdBy: me }, { status: { $ne: 'draft' } }] }];
  const reports = await directReportIds(req);
  return [{ $or: [{ createdBy: me }, ...(reports.length ? [{ createdBy: { $in: reports }, status: { $ne: 'draft' } }] : [])] }];
}

async function findVisible(req, { includeDeleted = false } = {}) {
  const filter = { workspaceId: req.workspace._id, _id: req.params.txId, $and: await visibilityConditions(req) };
  if (!includeDeleted) filter.deletedAt = null;
  const tx = await Transaction.findOne(filter);
  if (!tx) throw notFound('Transaction');
  return tx;
}

/**
 * Who may edit/delete (scope §6.3):
 * - Individual: always.
 * - Company income/transfers: Owner, Admin, Finance.
 * - Company expenses: the submitter while Draft or Returned (pending ones must be
 *   withdrawn first). Approved/rejected expenses are locked; Finance, Admin or the
 *   Owner may delete an approved one to correct it.
 */
function assertCanModify(req, tx, { deleting = false } = {}) {
  if (isIndividual(req)) return;
  if (tx.type !== 'expense') {
    if (canManageMoney(req)) return;
    throw new HttpError(403, 'Only Finance, Admin or the Owner can change this');
  }
  if (['draft', 'returned'].includes(tx.status)) {
    if (isMine(req, tx)) return;
    throw new HttpError(403, 'Only the person who submitted this expense can change it');
  }
  if (PENDING.includes(tx.status)) {
    throw new HttpError(409, 'This expense is waiting for approval. Withdraw it first to make changes.', { code: 'PENDING_APPROVAL' });
  }
  if (deleting && tx.status === 'rejected' && (isMine(req, tx) || canManageMoney(req))) return;
  throw new HttpError(
    409,
    tx.status === 'approved' ? 'Approved expenses are locked. Finance can correct one with a reversal entry.' : 'Rejected expenses are locked',
    { code: 'LOCKED' },
  );
}

async function checkAccount(req, accountId, label = 'Account') {
  const account = await Account.findOne({ _id: accountId, workspaceId: req.workspace._id });
  if (!account) throw new HttpError(400, `${label} not found in this workspace`);
  if (account.archived) throw new HttpError(400, `${label} is archived`);
  return account;
}

export async function checkCategory(req, categoryId, type) {
  const category = await Category.findOne({ _id: categoryId, workspaceId: req.workspace._id });
  if (!category) throw new HttpError(400, 'Category not found in this workspace');
  if (category.archived) throw new HttpError(400, 'Category is archived');
  if (category.type !== type) throw new HttpError(400, `Choose an ${type} category`);
  return category;
}

export async function checkCostCentre(req, costCentreId) {
  const cc = await CostCentre.findOne({ _id: costCentreId, workspaceId: req.workspace._id });
  if (!cc) throw new HttpError(400, 'Cost centre not found in this workspace');
  if (cc.archived) throw new HttpError(400, 'Cost centre is archived');
  return cc;
}

/** Account used when none is given: the user's last-used account, else the default one. */
export async function defaultAccountId(req) {
  const last = req.membership.lastAccountId
    ? await Account.findOne({ _id: req.membership.lastAccountId, workspaceId: req.workspace._id, archived: false })
    : null;
  if (last) return last._id;
  const def = await Account.findOne({ workspaceId: req.workspace._id, isDefault: true, archived: false });
  if (def) return def._id;
  const any = await Account.findOne({ workspaceId: req.workspace._id, archived: false }).sort({ createdAt: 1 });
  if (!any) throw new HttpError(400, 'Add an account first');
  return any._id;
}

const respond = async (res, status, tx, extra = {}) => {
  await tx.populate(POPULATE);
  res.status(status).json({ transaction: tx, alertsTriggered: [], ...extra });
};

/** Builds the Mongo filter for the list and the CSV export from validated query params. */
export async function buildListFilter(req, q) {
  const zone = req.workspace.timezone;
  const and = await visibilityConditions(req);
  const filter = { workspaceId: req.workspace._id, deletedAt: null };

  if (q.from || q.to) {
    filter.date = {};
    if (q.from) filter.date.$gte = DateTime.fromJSDate(q.from, { zone: 'utc' }).setZone(zone, { keepLocalTime: true }).startOf('day').toJSDate();
    if (q.to) filter.date.$lt = DateTime.fromJSDate(q.to, { zone: 'utc' }).setZone(zone, { keepLocalTime: true }).startOf('day').plus({ days: 1 }).toJSDate();
  }
  if (q.type) filter.type = q.type;
  if (q.categoryId) filter.categoryId = q.categoryId;
  if (q.costCentreId) filter.costCentreId = q.costCentreId;
  if (q.status) filter.status = q.status === 'pending' ? { $in: PENDING } : q.status;
  if (q.submittedBy) filter.createdBy = q.submittedBy;
  if (q.mine) filter.createdBy = req.user._id;
  if (q.accountId) and.push({ $or: [{ accountId: q.accountId }, { toAccountId: q.accountId }] });
  if (q.tag) filter.tags = q.tag;
  if (q.minAmount != null || q.maxAmount != null) {
    filter.amount = {};
    if (q.minAmount != null) filter.amount.$gte = q.minAmount;
    if (q.maxAmount != null) filter.amount.$lte = q.maxAmount;
  }
  if (q.search) {
    const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.note = { $regex: escaped, $options: 'i' };
  }
  filter.$and = and;
  return filter;
}

// GET /api/w/:workspaceId/transactions/tags   → tags on transactions the user can see (for filter suggestions)
export async function listTags(req, res) {
  const filter = { workspaceId: req.workspace._id, deletedAt: null, tags: { $exists: true, $ne: [] }, $and: await visibilityConditions(req) };
  const tags = await Transaction.distinct('tags', filter);
  res.json({ tags: tags.filter(Boolean).sort((a, b) => a.localeCompare(b)).slice(0, 200) });
}

// GET /api/w/:workspaceId/transactions
export async function listTransactions(req, res) {
  const q = req.valid.query;
  const filter = await buildListFilter(req, q);
  const sortField = q.sort.replace('-', '');
  const sort = { [sortField]: q.sort.startsWith('-') ? -1 : 1, _id: -1 };

  const [items, total] = await Promise.all([
    Transaction.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit).populate(POPULATE),
    Transaction.countDocuments(filter),
  ]);
  res.json({ transactions: items, page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) });
}

// POST /api/w/:workspaceId/transactions
// Company expenses: `submit: false` saves a Draft; otherwise it goes into approval.
export async function createTransaction(req, res) {
  const body = req.body;
  const company = !isIndividual(req);

  if ((body.type === 'income' || body.type === 'transfer') && !canManageMoney(req)) {
    throw new HttpError(403, `Only Finance, Admin or the Owner can record ${body.type === 'income' ? 'income' : 'transfers'}`);
  }

  const data = {
    workspaceId: req.workspace._id,
    createdBy: req.user._id,
    type: body.type,
    amount: body.amount,
    date: body.date,
    note: body.note ?? '',
    tags: body.tags ?? [],
    paymentMethod: body.paymentMethod ?? null,
    receipt: (await receiptFrom(req, body.receipt)) ?? undefined,
    status: needsApproval(req, body.type) ? 'draft' : 'approved',
    approvedAt: needsApproval(req, body.type) ? null : new Date(),
  };

  if (body.type === 'transfer') {
    if (body.accountId === body.toAccountId) throw new HttpError(400, 'Choose two different accounts');
    await checkAccount(req, body.accountId, 'From account');
    await checkAccount(req, body.toAccountId, 'To account');
    data.accountId = body.accountId;
    data.toAccountId = body.toAccountId;
  } else {
    if (body.categoryId) data.categoryId = (await checkCategory(req, body.categoryId, body.type))._id;

    if (company) {
      const ccId = body.costCentreId === undefined ? req.membership.defaultCostCentreId : body.costCentreId;
      if (ccId) data.costCentreId = (await checkCostCentre(req, ccId))._id;
    }
    if (company && body.type === 'expense') data.paidBy = body.paidBy ?? 'company';

    // Company Members never choose an account; Finance assigns one at final approval (scope §6.3).
    const personal = data.paidBy === 'personal';
    if (!personal) {
      if (body.accountId) {
        if (company && !canManageMoney(req)) throw new HttpError(403, 'Only Finance can assign company accounts');
        data.accountId = (await checkAccount(req, body.accountId))._id;
      } else if (!company || body.type === 'income') {
        data.accountId = await defaultAccountId(req);
      }
    }
  }

  // Check the receipt rule before saving, so a refused submit doesn't leave a draft behind.
  if (data.status === 'draft' && body.submit !== false) assertReceipt(req.workspace, data);

  const tx = await Transaction.create(data);
  if (tx.type !== 'expense') await audit(req, { action: `${tx.type}.create`, entity: 'transaction', entityId: tx._id, summary: `Recorded ${describeTx(tx)}`, after: pick(tx, AUDIT_FIELDS) });

  if (data.accountId && String(req.membership.lastAccountId) !== String(data.accountId)) {
    req.membership.lastAccountId = data.accountId;
    await req.membership.save();
  }

  let autoApproved = false;
  if (tx.status === 'draft' && body.submit !== false) ({ autoApproved } = await submitForApproval(tx, req.workspace, req.user._id));

  const alertsTriggered = tx.status === 'approved' && tx.type !== 'transfer' ? await checkAlerts(req.workspace) : [];
  await checkLargeExpense(req.workspace, tx);
  await respond(res, 201, tx, { alertsTriggered, autoApproved });
}

// GET /api/w/:workspaceId/transactions/:txId
export async function getTransaction(req, res) {
  const tx = await findVisible(req);
  await tx.populate(POPULATE);
  res.json({ transaction: tx });
}

// PATCH /api/w/:workspaceId/transactions/:txId   (`submit: true` also resubmits a draft/returned expense)
export async function updateTransaction(req, res) {
  const tx = await findVisible(req);
  assertCanModify(req, tx);
  const { submit, receipt, ...body } = req.body;
  const before = pick(tx, AUDIT_FIELDS);
  const newReceipt = await receiptFrom(req, receipt);
  if (newReceipt !== undefined) tx.receipt = newReceipt ?? undefined;

  if (tx.type === 'transfer') {
    if (body.categoryId) throw new HttpError(400, 'Transfers have no category');
    const from = body.accountId ?? String(tx.accountId);
    const to = body.toAccountId ?? String(tx.toAccountId);
    if (from === to) throw new HttpError(400, 'Choose two different accounts');
    if (body.accountId) await checkAccount(req, body.accountId, 'From account');
    if (body.toAccountId) await checkAccount(req, body.toAccountId, 'To account');
  } else {
    if (body.toAccountId) throw new HttpError(400, 'Only transfers have a "to" account');
    if (body.categoryId) await checkCategory(req, body.categoryId, tx.type);
    if (body.categoryId === null && tx.type === 'expense') throw new HttpError(400, 'Expenses need a category');
    if (body.costCentreId) await checkCostCentre(req, body.costCentreId);
    if (body.accountId) {
      if (!isIndividual(req) && !canManageMoney(req)) throw new HttpError(403, 'Only Finance can assign company accounts');
      await checkAccount(req, body.accountId);
    }
  }

  Object.assign(tx, body);
  if (submit && ['draft', 'returned'].includes(tx.status)) assertReceipt(req.workspace, tx);
  await tx.save();
  if (tx.type !== 'expense') await audit(req, { action: `${tx.type}.update`, entity: 'transaction', entityId: tx._id, summary: `Edited ${describeTx(tx)}`, before, after: pick(tx, AUDIT_FIELDS) });

  let autoApproved = false;
  if (submit && ['draft', 'returned'].includes(tx.status)) ({ autoApproved } = await submitForApproval(tx, req.workspace, req.user._id));

  const alertsTriggered = tx.status === 'approved' && tx.type !== 'transfer' ? await checkAlerts(req.workspace) : [];
  await respond(res, 200, tx, { alertsTriggered, autoApproved });
}

// DELETE /api/w/:workspaceId/transactions/:txId  (soft delete, so the UI can offer "Undo")
export async function deleteTransaction(req, res) {
  const tx = await findVisible(req);
  assertCanModify(req, tx, { deleting: true });
  tx.deletedAt = new Date();
  await tx.save();
  await audit(req, { action: 'transaction.delete', entity: 'transaction', entityId: tx._id, summary: `Deleted ${describeTx(tx)}`, before: pick(tx, AUDIT_FIELDS) });
  res.json({ message: 'Transaction deleted', id: tx._id });
}

// POST /api/w/:workspaceId/transactions/:txId/restore  (undo a delete)
export async function restoreTransaction(req, res) {
  const tx = await findVisible(req, { includeDeleted: true });
  if (!tx.deletedAt) throw new HttpError(409, 'Transaction is not deleted');
  assertCanModify(req, tx, { deleting: true });
  tx.deletedAt = null;
  await tx.save();
  await audit(req, { action: 'transaction.restore', entity: 'transaction', entityId: tx._id, summary: `Restored ${describeTx(tx)}` });
  await respond(res, 200, tx);
}

// POST /api/w/:workspaceId/transactions/:txId/submit
export async function submitTransaction(req, res) {
  const tx = await findVisible(req);
  if (!needsApproval(req, tx.type)) throw new HttpError(400, 'Only company expenses go through approval');
  if (!isMine(req, tx)) throw new HttpError(403, 'Only the person who created this expense can submit it');
  assertReceipt(req.workspace, tx);
  const { autoApproved } = await submitForApproval(tx, req.workspace, req.user._id);
  const alertsTriggered = tx.status === 'approved' ? await checkAlerts(req.workspace) : [];
  await respond(res, 200, tx, { autoApproved, alertsTriggered });
}

// POST /api/w/:workspaceId/transactions/:txId/withdraw
export async function withdrawTransaction(req, res) {
  const tx = await findVisible(req);
  await withdrawItem(tx, req);
  await respond(res, 200, tx);
}

// GET /api/w/:workspaceId/transactions/:txId/timeline
export async function getTimeline(req, res) {
  const tx = await findVisible(req, { includeDeleted: true });
  res.json({ timeline: await timelineFor({ transactionId: tx._id }), status: tx.status });
}

// POST /api/w/:workspaceId/transactions/:txId/reimbursed   body: { reimbursed: true|false }
export async function setReimbursed(req, res) {
  const tx = await findVisible(req);
  if (tx.type !== 'expense' || tx.paidBy !== 'personal' || tx.status !== 'approved') {
    throw new HttpError(400, 'Only approved personal (out-of-pocket) expenses can be reimbursed');
  }
  const was = !!tx.reimbursedAt;
  tx.reimbursedAt = req.body.reimbursed ? (tx.reimbursedAt ?? new Date()) : null;
  tx.reimbursedBy = req.body.reimbursed ? req.user._id : null;
  await tx.save();
  await audit(req, { action: tx.reimbursedAt ? 'reimbursement.mark' : 'reimbursement.unmark', entity: 'transaction', entityId: tx._id, summary: `${tx.reimbursedAt ? 'Marked' : 'Unmarked'} ${describeTx(tx)} as reimbursed` });
  if (!was && tx.reimbursedAt) {
    await notify(req.workspace._id, [tx.createdBy], {
      type: 'reimbursed',
      title: `${tx.note ? `"${tx.note}"` : 'Your expense'} (${formatGBP(tx.amount)}) was marked reimbursed`,
      link: '/reimbursements',
    });
  }
  await respond(res, 200, tx);
}

// POST /api/w/:workspaceId/transactions/:txId/reverse   body: { reason, amount? }
// Finance correction of an approved company expense (scope §6.3): a new, approved
// entry with a negative amount, linked by reversalOf. Partial reversals are allowed.
export async function reverseTransaction(req, res) {
  if (isIndividual(req)) throw new HttpError(400, 'Individual workspaces can simply edit the expense');
  const tx = await findVisible(req);
  if (tx.type !== 'expense' || tx.status !== 'approved' || tx.reversalOf || tx.amount < 0) {
    throw new HttpError(400, 'Only approved expenses can be reversed');
  }
  const previous = await Transaction.aggregate([
    { $match: { workspaceId: req.workspace._id, reversalOf: tx._id, deletedAt: null } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const left = tx.amount + (previous[0]?.total ?? 0); // reversals are negative
  if (left <= 0) throw new HttpError(409, 'This expense has already been fully reversed', { code: 'ALREADY_REVERSED' });
  const amount = req.body.amount ?? left;
  if (amount > left) throw new HttpError(400, `You can reverse up to ${formatGBP(left)}`);

  const reversal = await Transaction.create({
    workspaceId: req.workspace._id,
    createdBy: req.user._id,
    type: 'expense',
    amount: -amount,
    date: new Date(),
    note: `Reversal: ${tx.note || 'expense'} — ${req.body.reason}`,
    categoryId: tx.categoryId,
    costCentreId: tx.costCentreId,
    accountId: tx.accountId,
    paidBy: tx.paidBy,
    reversalOf: tx._id,
    status: 'approved',
    approvedAt: new Date(),
    tags: ['reversal'],
  });
  await audit(req, {
    action: 'transaction.reverse',
    entity: 'transaction',
    entityId: tx._id,
    summary: `Reversed ${formatGBP(amount)} of ${describeTx(tx)}: ${req.body.reason}`,
    after: { reversalId: reversal._id, amount: -amount },
  });
  await notify(req.workspace._id, String(tx.createdBy) === String(req.user._id) ? [] : [tx.createdBy], {
    type: 'approval_approved',
    title: `Finance reversed ${formatGBP(amount)} of ${tx.note ? `"${tx.note}"` : 'your expense'}`,
    body: req.body.reason,
    link: '/transactions',
  });
  const alertsTriggered = await checkAlerts(req.workspace);
  await respond(res, 201, reversal, { alertsTriggered, reversedAmount: amount, remaining: left - amount });
}
