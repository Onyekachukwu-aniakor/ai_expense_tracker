import { AuditLog, Membership, RecurringRule, Transaction, Upload, User } from '../models/index.js';
import { audit, pick } from '../services/audit.service.js';
import { notify } from '../services/notify.service.js';
import { sendOwnershipEmail } from '../utils/email.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils/HttpError.js';
import { createWorkspace as createWorkspaceWithDefaults, deleteWorkspaceData, listUserWorkspaces } from '../services/workspace.service.js';

// GET /api/workspaces  — for the workspace switcher
export async function listWorkspaces(req, res) {
  res.json({ workspaces: await listUserWorkspaces(req.user._id) });
}

// POST /api/workspaces
export async function createWorkspace(req, res) {
  const { workspace, membership } = await createWorkspaceWithDefaults({ ...req.body, owner: req.user });
  res.status(201).json({ workspace, role: membership.role });
}

// GET /api/w/:workspaceId   → plus what the nav needs: line-manager status and items awaiting this user
export async function getWorkspace(req, res) {
  const ws = req.workspace._id;
  const me = req.user._id;
  const directReports = await Membership.countDocuments({ workspaceId: ws, lineManagerId: me });
  const or = [{ status: 'pending_manager', currentApproverId: me }];
  if (['finance', 'owner'].includes(req.membership.role)) or.push({ status: 'pending_finance', createdBy: { $ne: me } });
  const [txCount, ruleCount] =
    req.workspace.type === 'company'
      ? await Promise.all([Transaction.countDocuments({ workspaceId: ws, deletedAt: null, $or: or }), RecurringRule.countDocuments({ workspaceId: ws, $or: or })])
      : [0, 0];
  res.json({
    workspace: req.workspace,
    role: req.membership.role,
    membership: { lineManagerId: req.membership.lineManagerId, defaultCostCentreId: req.membership.defaultCostCentreId },
    directReports,
    isLineManager: directReports > 0,
    pendingApprovals: txCount + ruleCount,
  });
}

// PATCH /api/w/:workspaceId  (owner, admin)
export async function updateWorkspace(req, res) {
  const { approvalSettings, logoUploadId, ...fields } = req.body;
  const before = { ...pick(req.workspace, ['name', 'timezone', 'accentColor', 'weekStartDay', 'monthStartDay', 'logoUploadId']), approvalSettings: { ...req.workspace.approvalSettings } };
  if (logoUploadId !== undefined) {
    if (logoUploadId && !(await Upload.exists({ _id: logoUploadId, workspaceId: req.workspace._id, kind: 'logo' }))) {
      throw new HttpError(400, 'Logo not found. Upload it again.');
    }
    req.workspace.logoUploadId = logoUploadId || null;
  }
  Object.assign(req.workspace, fields);
  if (approvalSettings) {
    for (const [key, value] of Object.entries(approvalSettings)) req.workspace.approvalSettings[key] = value;
  }
  await req.workspace.save();
  await audit(req, {
    action: 'workspace.update',
    entity: 'workspace',
    entityId: req.workspace._id,
    summary: 'Changed workspace settings',
    before,
    after: { ...pick(req.workspace, ['name', 'timezone', 'accentColor', 'weekStartDay', 'monthStartDay', 'logoUploadId']), approvalSettings: { ...req.workspace.approvalSettings } },
  });
  res.json({ workspace: req.workspace });
}

// POST /api/w/:workspaceId/transfer-ownership   body: { userId }   (Owner; company)
export async function requestOwnershipTransfer(req, res) {
  if (req.workspace.type !== 'company') throw new HttpError(400, 'Only company workspaces can change owner');
  const { userId } = req.body;
  if (String(userId) === String(req.user._id)) throw new HttpError(400, "You're already the Owner");
  const target = await Membership.findOne({ workspaceId: req.workspace._id, userId });
  if (!target) throw new HttpError(400, 'Choose someone who is a member of this workspace');
  const user = await User.findById(userId);
  if (user.isDemo !== req.user.isDemo) throw new HttpError(400, 'Not available for this member');
  req.workspace.pendingOwnerId = userId;
  await req.workspace.save();
  await notify(req.workspace._id, [userId], {
    type: 'ownership_transfer',
    title: `${req.user.firstName} ${req.user.lastName} wants to make you the Owner of ${req.workspace.name}`,
    body: 'Accept or decline in Settings.',
    link: '/settings',
  });
  if (!user.isDemo) await sendOwnershipEmail({ to: user.email, firstName: user.firstName, fromName: `${req.user.firstName} ${req.user.lastName}`, workspaceName: req.workspace.name, url: `${env.APP_URL}/settings` });
  await audit(req, { action: 'ownership.request', entity: 'workspace', entityId: req.workspace._id, summary: `Asked ${user.firstName} ${user.lastName} to become the Owner` });
  res.json({ workspace: req.workspace });
}

// POST /api/w/:workspaceId/transfer-ownership/accept   (the invited new Owner)
// The old Owner becomes an Admin (scope §4).
export async function acceptOwnershipTransfer(req, res) {
  const ws = req.workspace;
  if (!ws.pendingOwnerId || String(ws.pendingOwnerId) !== String(req.user._id)) throw new HttpError(409, 'There is no ownership transfer waiting for you');
  const oldOwnerId = ws.ownerId;
  await Membership.updateOne({ workspaceId: ws._id, userId: oldOwnerId }, { role: 'admin' });
  await Membership.updateOne({ workspaceId: ws._id, userId: req.user._id }, { role: 'owner' });
  ws.ownerId = req.user._id;
  ws.pendingOwnerId = null;
  await ws.save();
  await notify(ws._id, [oldOwnerId], { type: 'ownership_transfer', title: `${req.user.firstName} ${req.user.lastName} is now the Owner of ${ws.name}. You're an Admin.`, link: '/settings' });
  await audit(req, { action: 'ownership.accept', entity: 'workspace', entityId: ws._id, summary: `${req.user.firstName} ${req.user.lastName} became the Owner`, before: { ownerId: oldOwnerId }, after: { ownerId: req.user._id } });
  res.json({ workspace: ws, role: 'owner' });
}

// DELETE /api/w/:workspaceId/transfer-ownership   (Owner cancels, or the invited person declines)
export async function cancelOwnershipTransfer(req, res) {
  const ws = req.workspace;
  if (!ws.pendingOwnerId) throw new HttpError(409, 'No ownership transfer is pending');
  const isOwner = String(ws.ownerId) === String(req.user._id);
  const isTarget = String(ws.pendingOwnerId) === String(req.user._id);
  if (!isOwner && !isTarget) throw new HttpError(403, 'You do not have permission to do this');
  const target = ws.pendingOwnerId;
  ws.pendingOwnerId = null;
  await ws.save();
  if (isTarget) await notify(ws._id, [ws.ownerId], { type: 'ownership_transfer', title: `${req.user.firstName} ${req.user.lastName} declined to become the Owner`, link: '/settings' });
  await audit(req, { action: isTarget ? 'ownership.decline' : 'ownership.cancel', entity: 'workspace', entityId: ws._id, summary: isTarget ? 'Declined the ownership transfer' : 'Cancelled the ownership transfer', before: { pendingOwnerId: target } });
  res.json({ workspace: ws });
}

// GET /api/w/:workspaceId/audit-log?entity=&before=&limit=   (Owner, Admin, Auditor)
export async function getAuditLog(req, res) {
  const { entity, before, limit } = req.valid.query;
  const filter = { workspaceId: req.workspace._id };
  if (entity) filter.entity = entity;
  if (before) filter.createdAt = { $lt: before };
  const entries = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit + 1).populate('userId', 'firstName lastName').lean();
  const page = entries.slice(0, limit).map((e) => ({
    id: e._id,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId,
    summary: e.summary,
    before: e.before,
    after: e.after,
    createdAt: e.createdAt,
    user: e.userId ? { id: e.userId._id, name: `${e.userId.firstName} ${e.userId.lastName}` } : null,
  }));
  res.json({ entries: page, nextBefore: entries.length > limit ? page.at(-1).createdAt : null });
}

// DELETE /api/w/:workspaceId  (owner only)
export async function deleteWorkspace(req, res) {
  const count = await Membership.countDocuments({ userId: req.user._id });
  if (count <= 1) {
    throw new HttpError(409, "You can't delete your only workspace", { code: 'LAST_WORKSPACE' });
  }
  await deleteWorkspaceData(req.workspace._id);
  if (String(req.user.lastWorkspaceId) === String(req.workspace._id)) {
    req.user.lastWorkspaceId = null;
    await req.user.save();
  }
  res.json({ message: 'Workspace deleted' });
}
