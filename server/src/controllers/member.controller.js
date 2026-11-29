import { audit, pick } from '../services/audit.service.js';
import { AuditLog, CostCentre, Invite, Membership, RecurringRule, Transaction, User, Workspace } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { hashToken, randomToken } from '../utils/tokens.js';
import { sendInviteEmail } from '../utils/email.js';
import { env } from '../config/env.js';
import { notify } from '../services/notify.service.js';
import { listUserWorkspaces } from '../services/workspace.service.js';

const INVITE_DAYS = 7;
const devToken = (token) => (!env.emailEnabled && !env.isProduction ? { dev: { token } } : {});

function assertCompany(req) {
  if (req.workspace.type !== 'company') throw new HttpError(400, 'Members, invites and cost centres are for company workspaces');
}

async function memberOrThrow(req, userId, label = 'Line manager') {
  const m = await Membership.findOne({ workspaceId: req.workspace._id, userId });
  if (!m) throw new HttpError(400, `${label} must be a member of this workspace`);
  return m;
}

/** Refuses a line-manager assignment that would create a loop (A manages B manages A). */
async function assertNoCycle(req, memberUserId, managerUserId) {
  let current = managerUserId;
  for (let i = 0; current && i < 50; i++) {
    if (String(current) === String(memberUserId)) throw new HttpError(400, "That would make someone their own manager's manager");
    const m = await Membership.findOne({ workspaceId: req.workspace._id, userId: current }, { lineManagerId: 1 }).lean();
    current = m?.lineManagerId;
  }
}

// ── Members ──────────────────────────────────────────────────────────────────

// GET /api/w/:workspaceId/members
export async function listMembers(req, res) {
  assertCompany(req);
  const rows = await Membership.find({ workspaceId: req.workspace._id }).populate('userId', 'firstName lastName email').sort({ createdAt: 1 }).lean();
  const reports = new Map();
  for (const r of rows) if (r.lineManagerId) reports.set(String(r.lineManagerId), (reports.get(String(r.lineManagerId)) ?? 0) + 1);
  const name = new Map(rows.filter((r) => r.userId).map((r) => [String(r.userId._id), `${r.userId.firstName} ${r.userId.lastName}`]));
  const members = rows
    .filter((r) => r.userId)
    .map((r) => ({
      id: r._id,
      userId: r.userId._id,
      firstName: r.userId.firstName,
      lastName: r.userId.lastName,
      email: r.userId.email,
      role: r.role,
      lineManagerId: r.lineManagerId,
      lineManagerName: r.lineManagerId ? (name.get(String(r.lineManagerId)) ?? null) : null,
      defaultCostCentreId: r.defaultCostCentreId,
      directReports: reports.get(String(r.userId._id)) ?? 0,
      joinedAt: r.createdAt,
      isYou: String(r.userId._id) === String(req.user._id),
    }));
  const invites = await Invite.find({ workspaceId: req.workspace._id, acceptedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ members, invites });
}

// PATCH /api/w/:workspaceId/members/:memberId   body: { role?, lineManagerId?, defaultCostCentreId? }
export async function updateMember(req, res) {
  assertCompany(req);
  const m = await Membership.findOne({ _id: req.params.memberId, workspaceId: req.workspace._id });
  if (!m) throw notFound('Member');
  const b = req.body;
  const before = pick(m, ['role', 'lineManagerId', 'defaultCostCentreId']);
  const who = await User.findById(m.userId, { firstName: 1, lastName: 1 }).lean();

  if (b.role !== undefined && b.role !== m.role) {
    if (m.role === 'owner') throw new HttpError(400, "The Owner's role can't be changed. Transfer ownership instead.");
    if (b.role === 'owner') throw new HttpError(400, 'Use ownership transfer to make someone the Owner');
    if (String(m.userId) === String(req.user._id)) throw new HttpError(400, "You can't change your own role");
    m.role = b.role;
  }
  if (b.lineManagerId !== undefined) {
    if (b.lineManagerId) {
      if (String(b.lineManagerId) === String(m.userId)) throw new HttpError(400, "Someone can't be their own line manager");
      await memberOrThrow(req, b.lineManagerId);
      await assertNoCycle(req, m.userId, b.lineManagerId);
    }
    m.lineManagerId = b.lineManagerId || null;
  }
  if (b.defaultCostCentreId !== undefined) {
    if (b.defaultCostCentreId && !(await CostCentre.exists({ _id: b.defaultCostCentreId, workspaceId: req.workspace._id }))) {
      throw new HttpError(400, 'Cost centre not found in this workspace');
    }
    m.defaultCostCentreId = b.defaultCostCentreId || null;
  }
  await m.save();
  await audit(req, { action: 'member.update', entity: 'member', entityId: m._id, summary: `Changed ${who?.firstName ?? 'a member'} ${who?.lastName ?? ''}'s role, line manager or cost centre`.replace(/\s+/g, ' '), before, after: pick(m, ['role', 'lineManagerId', 'defaultCostCentreId']) });
  res.json({ member: m });
}

// DELETE /api/w/:workspaceId/members/:memberId
// Their pending approvals go to their own line manager, or to Finance if they have none (scope §4).
export async function removeMember(req, res) {
  assertCompany(req);
  const m = await Membership.findOne({ _id: req.params.memberId, workspaceId: req.workspace._id });
  if (!m) throw notFound('Member');
  if (m.role === 'owner') throw new HttpError(400, "The Owner can't be removed");
  if (String(m.userId) === String(req.user._id)) throw new HttpError(400, "You can't remove yourself");

  const ws = req.workspace._id;
  const successor = m.lineManagerId ?? null;
  for (const Model of [Transaction, RecurringRule]) {
    const waiting = { workspaceId: ws, status: 'pending_manager', currentApproverId: m.userId };
    if (successor) await Model.updateMany(waiting, { currentApproverId: successor });
    else await Model.updateMany(waiting, { status: 'pending_finance', currentApproverId: null });
  }
  // Their direct reports now report to the removed person's manager.
  await Membership.updateMany({ workspaceId: ws, lineManagerId: m.userId }, { lineManagerId: successor });
  const gone = await User.findById(m.userId, { firstName: 1, lastName: 1, email: 1 }).lean();
  await m.deleteOne();
  await audit(req, { action: 'member.remove', entity: 'member', entityId: m._id, summary: `Removed ${gone ? `${gone.firstName} ${gone.lastName} (${gone.email})` : 'a member'}`, before: { role: m.role } });
  await User.updateOne({ _id: m.userId, lastWorkspaceId: ws }, { lastWorkspaceId: null });
  res.json({ message: 'Member removed', id: m._id });
}

// ── Invites ──────────────────────────────────────────────────────────────────

// POST /api/w/:workspaceId/invites   body: { email, role, lineManagerId?, defaultCostCentreId? }
export async function createInvite(req, res) {
  assertCompany(req);
  const { email, role, lineManagerId = null, defaultCostCentreId = null } = req.body;
  const existingUser = await User.findOne({ email }, { _id: 1 }).lean();
  if (existingUser && (await Membership.exists({ workspaceId: req.workspace._id, userId: existingUser._id }))) {
    throw new HttpError(409, 'This person is already a member', { code: 'ALREADY_MEMBER' });
  }
  if (lineManagerId) await memberOrThrow(req, lineManagerId);
  if (defaultCostCentreId && !(await CostCentre.exists({ _id: defaultCostCentreId, workspaceId: req.workspace._id }))) {
    throw new HttpError(400, 'Cost centre not found in this workspace');
  }

  // Only the newest invite for an email works.
  await Invite.deleteMany({ workspaceId: req.workspace._id, email, acceptedAt: null });
  const token = randomToken();
  const invite = await Invite.create({
    workspaceId: req.workspace._id,
    email,
    role,
    lineManagerId,
    defaultCostCentreId,
    invitedBy: req.user._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
  });
  await sendInviteEmail({ email, inviter: req.user, workspace: req.workspace, role, token });
  await audit(req, { action: 'invite.create', entity: 'invite', entityId: invite._id, summary: `Invited ${email} as ${role}` });
  res.status(201).json({ invite, ...devToken(token) });
}

// DELETE /api/w/:workspaceId/invites/:inviteId
export async function revokeInvite(req, res) {
  const invite = await Invite.findOneAndDelete({ _id: req.params.inviteId, workspaceId: req.workspace._id, acceptedAt: null });
  if (!invite) throw notFound('Invite');
  await audit(req, { action: 'invite.revoke', entity: 'invite', entityId: invite._id, summary: `Cancelled the invite for ${invite.email}` });
  res.json({ message: 'Invite cancelled', id: invite._id });
}

async function findValidInvite(token) {
  const invite = await Invite.findOne({ tokenHash: hashToken(token), acceptedAt: null, expiresAt: { $gt: new Date() } });
  if (!invite) throw new HttpError(400, 'This invite link is invalid or has expired', { code: 'INVALID_TOKEN' });
  return invite;
}

// GET /api/invites/:token   (public: shows who invited you to what)
export async function previewInvite(req, res) {
  const invite = await findValidInvite(req.params.token);
  const [workspace, inviter] = await Promise.all([Workspace.findById(invite.workspaceId, { name: 1 }).lean(), User.findById(invite.invitedBy, { firstName: 1, lastName: 1 }).lean()]);
  res.json({
    invite: {
      email: invite.email,
      role: invite.role,
      workspaceName: workspace?.name ?? 'a workspace',
      invitedBy: inviter ? `${inviter.firstName} ${inviter.lastName}` : null,
      expiresAt: invite.expiresAt,
      hasAccount: !!(await User.exists({ email: invite.email })),
    },
  });
}

// POST /api/invites/:token/accept   (signed in, with the invited email)
export async function acceptInvite(req, res) {
  const invite = await findValidInvite(req.params.token);
  if (req.user.email !== invite.email) {
    throw new HttpError(403, `This invite is for ${invite.email}. Sign in with that email to accept it.`, { code: 'WRONG_ACCOUNT' });
  }
  const exists = await Membership.exists({ workspaceId: invite.workspaceId, userId: req.user._id });
  if (!exists) {
    // The manager may have left since the invite was sent.
    const lm = invite.lineManagerId && (await Membership.exists({ workspaceId: invite.workspaceId, userId: invite.lineManagerId })) ? invite.lineManagerId : null;
    await Membership.create({
      workspaceId: invite.workspaceId,
      userId: req.user._id,
      role: invite.role,
      lineManagerId: lm,
      defaultCostCentreId: invite.defaultCostCentreId,
    });
  }
  invite.acceptedAt = new Date();
  await invite.save();
  await AuditLog.create({ workspaceId: invite.workspaceId, userId: req.user._id, action: 'invite.accept', entity: 'member', summary: `${req.user.firstName} ${req.user.lastName} joined as ${invite.role}` });
  req.user.lastWorkspaceId = invite.workspaceId;
  await req.user.save();

  const admins = await Membership.find({ workspaceId: invite.workspaceId, role: { $in: ['owner', 'admin'] } }, { userId: 1 }).lean();
  await notify(invite.workspaceId, admins.map((a) => a.userId), {
    type: 'member_joined',
    title: `${req.user.firstName} ${req.user.lastName} joined the workspace`,
    link: '/settings/members',
  });
  res.json({ workspaceId: invite.workspaceId, user: req.user, workspaces: await listUserWorkspaces(req.user._id) });
}

// ── Cost centres ─────────────────────────────────────────────────────────────

// GET /api/w/:workspaceId/cost-centres
export async function listCostCentres(req, res) {
  const filter = { workspaceId: req.workspace._id };
  if (req.query.includeArchived !== 'true') filter.archived = false;
  const costCentres = await CostCentre.find(filter).sort({ name: 1 });
  const counts = await Membership.aggregate([
    { $match: { workspaceId: req.workspace._id, defaultCostCentreId: { $ne: null } } },
    { $group: { _id: '$defaultCostCentreId', n: { $sum: 1 } } },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ costCentres: costCentres.map((c) => ({ ...c.toJSON(), members: byId.get(String(c._id)) ?? 0 })) });
}

// POST /api/w/:workspaceId/cost-centres
export async function createCostCentre(req, res) {
  assertCompany(req);
  if (await CostCentre.exists({ workspaceId: req.workspace._id, name: req.body.name, archived: false })) {
    throw new HttpError(409, 'A cost centre with this name already exists');
  }
  const costCentre = await CostCentre.create({ workspaceId: req.workspace._id, name: req.body.name });
  await audit(req, { action: 'costCentre.create', entity: 'costCentre', entityId: costCentre._id, summary: `Added cost centre "${costCentre.name}"` });
  res.status(201).json({ costCentre });
}

// PATCH /api/w/:workspaceId/cost-centres/:ccId   body: { name?, archived? }
export async function updateCostCentre(req, res) {
  const cc = await CostCentre.findOne({ _id: req.params.ccId, workspaceId: req.workspace._id });
  if (!cc) throw notFound('Cost centre');
  const before = pick(cc, ['name', 'archived']);
  Object.assign(cc, req.body);
  await cc.save();
  await audit(req, { action: 'costCentre.update', entity: 'costCentre', entityId: cc._id, summary: `${req.body.archived ? 'Archived' : 'Changed'} cost centre "${cc.name}"`, before, after: pick(cc, ['name', 'archived']) });
  res.json({ costCentre: cc });
}
