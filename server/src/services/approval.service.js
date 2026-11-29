// Two-step expense approval (scope §6.8): line manager → Finance.
// Works for both company expenses (Transaction) and recurring expense rules
// (RecurringRule), which share the same approval fields.
import { Account, Approval, Membership, User } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { formatGBP } from '../utils/money.js';
import { notify } from './notify.service.js';

export const PENDING = ['pending_manager', 'pending_finance'];
export const FINAL_APPROVER_ROLES = ['finance', 'owner'];

const isRule = (doc) => doc.constructor.modelName === 'RecurringRule';
const refOf = (doc) => (isRule(doc) ? { recurringRuleId: doc._id } : { transactionId: doc._id });
const describe = (doc) => `${doc.note ? `"${doc.note}"` : isRule(doc) ? 'Recurring expense' : 'Expense'} (${formatGBP(doc.amount)})`;
const submitterLink = (doc) => (isRule(doc) ? '/recurring' : '/transactions');
const same = (a, b) => a != null && b != null && String(a) === String(b);

async function log(doc, workspaceId, actorId, action, step = null, comment = '') {
  await Approval.create({ workspaceId, ...refOf(doc), actorId, action, step, comment });
}

/** Finance users and the Owner who could give final approval (never the submitter). */
export async function financeApproverIds(workspaceId, submitterId) {
  const rows = await Membership.find({ workspaceId, role: { $in: FINAL_APPROVER_ROLES }, userId: { $ne: submitterId } }, { userId: 1 }).lean();
  return rows.map((r) => r.userId);
}

/** The submitter's line manager, if they have one who is still in the workspace. */
async function lineManagerOf(workspaceId, userId) {
  const m = await Membership.findOne({ workspaceId, userId }, { lineManagerId: 1 }).lean();
  if (!m?.lineManagerId || same(m.lineManagerId, userId)) return null;
  return (await Membership.exists({ workspaceId, userId: m.lineManagerId })) ? m.lineManagerId : null;
}

async function defaultAccountId(workspaceId) {
  const account = (await Account.findOne({ workspaceId, isDefault: true, archived: false })) ?? (await Account.findOne({ workspaceId, archived: false }).sort({ createdAt: 1 }));
  return account?._id ?? null;
}

async function finalise(doc, workspaceId, accountId) {
  if (doc.type === 'expense' && doc.paidBy !== 'personal' && !doc.accountId) doc.accountId = accountId ?? (await defaultAccountId(workspaceId));
  doc.status = 'approved';
  doc.approvedAt = new Date();
  doc.currentApproverId = null;
}

/**
 * Moves the item to the Finance step. If nobody else can give final approval
 * (e.g. a one-person company), it's approved straight away and the timeline says why.
 * Returns true if it was auto-approved.
 */
async function toFinanceStep(doc, workspace, actorId) {
  const approvers = await financeApproverIds(workspace._id, doc.createdBy);
  if (!approvers.length) {
    await finalise(doc, workspace._id);
    await doc.save();
    await log(doc, workspace._id, actorId, 'auto_approve', 'finance', 'Approved automatically: there is no other Finance user or Owner in this workspace.');
    return true;
  }
  doc.status = 'pending_finance';
  doc.currentApproverId = null;
  await doc.save();
  await notify(workspace._id, approvers, {
    type: 'approval_requested',
    title: `${describe(doc)} is waiting for Finance approval`,
    link: '/approvals',
  });
  return false;
}

/**
 * Submits (or resubmits) a Draft/Returned item.
 * - Amount changed since it was returned → starts again at the line manager.
 * - Unchanged and Finance returned it → goes straight back to Finance.
 * - No line manager, or at/below the auto-approve limit → skips to Finance.
 * Returns { autoApproved }.
 */
export async function submitForApproval(doc, workspace, actorId) {
  if (!['draft', 'returned'].includes(doc.status)) throw new HttpError(409, 'Only drafts and returned items can be submitted');
  const unchanged = doc.status === 'returned' && doc.returnedAmount === doc.amount;
  const backToFinance = unchanged && doc.returnedAtStep === 'finance';
  const limit = workspace.approvalSettings?.autoApproveLimit;
  const belowLimit = limit != null && doc.amount <= limit;
  const manager = backToFinance || belowLimit ? null : await lineManagerOf(workspace._id, doc.createdBy);

  doc.submittedAt = new Date();
  doc.returnedAtStep = null;
  doc.returnedAmount = null;
  doc.remindedAt = null;
  await log(doc, workspace._id, actorId, 'submit', manager ? 'manager' : 'finance');

  if (manager) {
    doc.status = 'pending_manager';
    doc.currentApproverId = manager;
    await doc.save();
    const submitter = await User.findById(doc.createdBy, { firstName: 1, lastName: 1 }).lean();
    await notify(workspace._id, [manager], {
      type: 'approval_requested',
      title: `${submitter?.firstName ?? 'A team member'} submitted ${describe(doc)} for your approval`,
      link: '/approvals',
    });
    return { autoApproved: false };
  }
  return { autoApproved: await toFinanceStep(doc, workspace, actorId) };
}

/** Which step the signed-in user can act on, or throws. No self-approval at any step. */
export function assertCanAct(doc, req) {
  if (same(doc.createdBy, req.user._id)) throw new HttpError(403, "You can't approve your own expense", { code: 'SELF_APPROVAL' });
  if (doc.status === 'pending_manager') {
    if (!same(doc.currentApproverId, req.user._id)) throw new HttpError(403, "This is waiting for the submitter's line manager");
    return 'manager';
  }
  if (doc.status === 'pending_finance') {
    if (!FINAL_APPROVER_ROLES.includes(req.membership.role)) throw new HttpError(403, 'Only Finance or the Owner can give final approval');
    return 'finance';
  }
  throw new HttpError(409, 'This item is not waiting for approval', { code: 'NOT_PENDING' });
}

/** Approves the current step. Final (Finance) approval of a Company-paid expense needs an account. */
export async function approveItem(doc, req, { accountId, comment = '' } = {}) {
  const step = assertCanAct(doc, req);
  const ws = req.workspace;

  if (step === 'manager') {
    await log(doc, ws._id, req.user._id, 'approve', 'manager', comment);
    const autoApproved = await toFinanceStep(doc, ws, req.user._id);
    if (autoApproved) await notifySubmitter(doc, ws, 'approved');
    return { step, final: autoApproved };
  }

  if (doc.type === 'expense' && doc.paidBy !== 'personal') {
    const chosen = accountId ?? doc.accountId;
    if (!chosen) throw new HttpError(400, 'Choose the company account this was paid from', { code: 'ACCOUNT_REQUIRED' });
    const account = await Account.findOne({ _id: chosen, workspaceId: ws._id, archived: false });
    if (!account) throw new HttpError(400, 'Account not found in this workspace');
    doc.accountId = account._id;
  }
  await finalise(doc, ws._id);
  await doc.save();
  await log(doc, ws._id, req.user._id, 'approve', 'finance', comment);
  await notifySubmitter(doc, ws, 'approved');
  return { step, final: true };
}

export async function returnItem(doc, req, comment) {
  const step = assertCanAct(doc, req);
  doc.status = 'returned';
  doc.returnedAtStep = step;
  doc.returnedAmount = doc.amount;
  doc.currentApproverId = null;
  await doc.save();
  await log(doc, req.workspace._id, req.user._id, 'return', step, comment);
  await notifySubmitter(doc, req.workspace, 'returned', comment);
  return { step };
}

export async function rejectItem(doc, req, comment) {
  const step = assertCanAct(doc, req);
  doc.status = 'rejected';
  doc.currentApproverId = null;
  await doc.save();
  await log(doc, req.workspace._id, req.user._id, 'reject', step, comment);
  await notifySubmitter(doc, req.workspace, 'rejected', comment);
  return { step };
}

/** The submitter pulls a pending item back to Draft. */
export async function withdrawItem(doc, req) {
  if (!same(doc.createdBy, req.user._id)) throw new HttpError(403, 'Only the submitter can withdraw this');
  if (!PENDING.includes(doc.status)) throw new HttpError(409, 'Only pending items can be withdrawn');
  doc.status = 'draft';
  doc.currentApproverId = null;
  await doc.save();
  await log(doc, req.workspace._id, req.user._id, 'withdraw');
}

async function notifySubmitter(doc, workspace, outcome, comment = '') {
  const titles = {
    approved: `${describe(doc)} was approved`,
    returned: `${describe(doc)} was returned for changes`,
    rejected: `${describe(doc)} was rejected`,
  };
  await notify(workspace._id, [doc.createdBy], {
    type: `approval_${outcome}`,
    title: titles[outcome],
    body: comment,
    link: submitterLink(doc),
  });
}

/** Timeline for an expense or recurring rule, oldest first, with actor names. */
export async function timelineFor(ref) {
  const rows = await Approval.find(ref).sort({ createdAt: 1 }).populate('actorId', 'firstName lastName').lean();
  return rows.map((r) => ({
    id: r._id,
    action: r.action,
    step: r.step,
    comment: r.comment,
    createdAt: r.createdAt,
    actor: r.actorId ? { id: r.actorId._id, name: `${r.actorId.firstName} ${r.actorId.lastName}` } : null,
  }));
}

/** Who is allowed to approve pending items for this user (for reassigning when a member is removed). */
export { lineManagerOf };
