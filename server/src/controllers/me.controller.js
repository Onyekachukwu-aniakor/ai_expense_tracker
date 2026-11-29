import bcrypt from 'bcryptjs';
import { AuthToken, Membership, Notification, Session, Upload, User, Workspace } from '../models/index.js';
import { deleteRemote } from '../services/storage.service.js';
import { PREF_DEFAULTS, resolvePrefs } from '../utils/notificationPrefs.js';
import { HttpError } from '../utils/HttpError.js';
import { clearSessionCookie } from '../services/session.service.js';
import { deleteWorkspaceData, listUserWorkspaces } from '../services/workspace.service.js';

const withPrefs = (user) => ({ ...user.toJSON(), notificationPrefs: resolvePrefs(user) });

// GET /api/me   (notificationPrefs come back merged with the defaults)
export async function getMe(req, res) {
  res.json({ user: withPrefs(req.user), workspaces: await listUserWorkspaces(req.user._id) });
}

// PATCH /api/me
export async function updateMe(req, res) {
  const { lastWorkspaceId, avatarUploadId, onboarded, notificationPrefs, ...fields } = req.body;
  if (avatarUploadId !== undefined) {
    if (avatarUploadId && !(await Upload.exists({ _id: avatarUploadId, kind: 'avatar', uploadedBy: req.user._id }))) throw new HttpError(400, 'Photo not found. Upload it again.');
    req.user.avatarUploadId = avatarUploadId || null;
  }
  if (onboarded) req.user.onboardedAt ??= new Date();
  if (notificationPrefs) {
    const merged = { ...(req.user.notificationPrefs ?? {}) };
    for (const [key, value] of Object.entries(notificationPrefs)) {
      if (PREF_DEFAULTS[key]) merged[key] = { ...(merged[key] ?? {}), ...value };
    }
    req.user.notificationPrefs = merged;
    req.user.markModified('notificationPrefs');
  }
  if (lastWorkspaceId) {
    const member = await Membership.exists({ workspaceId: lastWorkspaceId, userId: req.user._id });
    if (!member) throw new HttpError(404, 'Workspace not found');
    req.user.lastWorkspaceId = lastWorkspaceId;
  }
  Object.assign(req.user, fields);
  await req.user.save();
  res.json({ user: withPrefs(req.user) });
}

// POST /api/me/password  — keeps this session, signs out every other device
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect', { code: 'WRONG_PASSWORD' });
  }
  req.user.passwordHash = await bcrypt.hash(newPassword, 12);
  await req.user.save();
  await Session.deleteMany({ userId: req.user._id, _id: { $ne: req.sessionId } });
  res.json({ message: 'Password changed. Other devices have been signed out.' });
}

// DELETE /api/me
export async function deleteMe(req, res) {
  const user = req.user;
  if (!(await bcrypt.compare(req.body.password, user.passwordHash))) {
    throw new HttpError(400, 'Password is incorrect', { code: 'WRONG_PASSWORD' });
  }

  // Scope §5: the Owner of a company workspace must transfer ownership (or delete it) first.
  const ownedCompanies = await Workspace.find({ ownerId: user._id, type: 'company' }, { name: 1 }).lean();
  if (ownedCompanies.length) {
    throw new HttpError(409, 'Transfer ownership of your company workspace, or delete it, before deleting your account', {
      code: 'OWNER_MUST_TRANSFER',
      details: ownedCompanies.map((w) => ({ id: w._id, name: w.name })),
    });
  }

  const ownedPersonal = await Workspace.find({ ownerId: user._id }, { _id: 1 }).lean();
  for (const w of ownedPersonal) await deleteWorkspaceData(w._id);
  const avatars = await Upload.find({ uploadedBy: user._id, kind: 'avatar' }).lean();
  for (const a of avatars) await deleteRemote(a);
  await Promise.all([
    Upload.deleteMany({ uploadedBy: user._id, kind: 'avatar' }),
    Membership.deleteMany({ userId: user._id }),
    Notification.deleteMany({ userId: user._id }),
    AuthToken.deleteMany({ userId: user._id }),
    Session.deleteMany({ userId: user._id }),
  ]);
  await User.deleteOne({ _id: user._id });
  clearSessionCookie(res);
  res.json({ message: 'Your account has been deleted' });
}
