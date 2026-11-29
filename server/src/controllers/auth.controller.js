import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AuthToken, Session, User } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { hashToken, randomToken } from '../utils/tokens.js';
import { sendPasswordResetEmail, sendVerificationEmail } from '../utils/email.js';
import { clearSessionCookie, endAllSessions, SESSION_COOKIE, startSession } from '../services/session.service.js';
import { createWorkspace, listUserWorkspaces } from '../services/workspace.service.js';

const VERIFY_HOURS = 24;
const RESET_MINUTES = 30;
// Hash of a random string; compared against when the email doesn't exist.
const DUMMY_HASH = '$2b$12$9YFpSYq/l5Pwa.3Zw0zHqOeoreynWkS/sAH218In5O2hBPJgDBlGy';

// In development without Resend, return the token so it can be used from Postman.
const devToken = (token) => (!env.emailEnabled && !env.isProduction ? { dev: { token } } : {});

async function issueToken(userId, type, ttlMs) {
  await AuthToken.deleteMany({ userId, type }); // only the newest link works
  const token = randomToken();
  await AuthToken.create({ userId, type, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

/** Finds a valid, unused token and marks it used (single use). */
async function consumeToken(token, type) {
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), type, usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!record) throw new HttpError(400, 'This link is invalid or has expired', { code: 'INVALID_TOKEN' });
  return record;
}

// POST /api/auth/register
export async function register(req, res) {
  const { firstName, lastName, email, password, accountType, companyName } = req.body;
  if (await User.exists({ email })) {
    throw new HttpError(409, 'An account with this email already exists', { code: 'EMAIL_TAKEN' });
  }

  const user = await User.create({ firstName, lastName, email, passwordHash: await bcrypt.hash(password, 12) });
  const { workspace } = await createWorkspace({
    name: accountType === 'company' ? companyName : 'Personal',
    type: accountType,
    owner: user,
  });
  user.lastWorkspaceId = workspace._id;
  await user.save();

  const token = await issueToken(user._id, 'verify_email', VERIFY_HOURS * 3600_000);
  await sendVerificationEmail(user, token);

  res.status(201).json({
    message: 'Account created. Check your email to verify your address before signing in.',
    user,
    ...devToken(token),
  });
}

// POST /api/auth/verify-email
export async function verifyEmail(req, res) {
  const record = await consumeToken(req.body.token, 'verify_email');
  const user = await User.findByIdAndUpdate(record.userId, { emailVerifiedAt: new Date() }, { returnDocument: 'after' });
  if (!user) throw new HttpError(400, 'This link is invalid or has expired', { code: 'INVALID_TOKEN' });
  res.json({ message: 'Email verified. You can now sign in.' });
}

// POST /api/auth/resend-verification
export async function resendVerification(req, res) {
  const user = await User.findOne({ email: req.body.email, isDemo: false });
  let extra = {};
  if (user && !user.emailVerifiedAt) {
    const token = await issueToken(user._id, 'verify_email', VERIFY_HOURS * 3600_000);
    await sendVerificationEmail(user, token);
    extra = devToken(token);
  }
  // Same answer either way, so emails can't be probed.
  res.json({ message: 'If that account exists and is not verified, a new link has been sent.', ...extra });
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email, isDemo: false });
  // Compare even when the user doesn't exist, so response time doesn't reveal it.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Incorrect email or password', { code: 'INVALID_CREDENTIALS' });
  if (!user.emailVerifiedAt) {
    throw new HttpError(403, 'Please verify your email before signing in', { code: 'EMAIL_NOT_VERIFIED' });
  }

  await startSession(req, res, user._id);
  res.json({ user, workspaces: await listUserWorkspaces(user._id) });
}

// POST /api/auth/logout  (works even if the session already expired)
export async function logout(req, res) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  clearSessionCookie(res);
  res.json({ message: 'Signed out' });
}

// POST /api/auth/logout-all  (requires auth)
export async function logoutAll(req, res) {
  await endAllSessions(req.user._id);
  clearSessionCookie(res);
  res.json({ message: 'Signed out of all devices' });
}

// POST /api/auth/forgot-password
export async function forgotPassword(req, res) {
  const user = await User.findOne({ email: req.body.email, isDemo: false });
  let extra = {};
  if (user) {
    const token = await issueToken(user._id, 'reset_password', RESET_MINUTES * 60_000);
    await sendPasswordResetEmail(user, token);
    extra = devToken(token);
  }
  res.json({ message: 'If an account exists for that email, a reset link has been sent.', ...extra });
}

// POST /api/auth/reset-password
export async function resetPassword(req, res) {
  const record = await consumeToken(req.body.token, 'reset_password');
  const user = await User.findById(record.userId);
  if (!user) throw new HttpError(400, 'This link is invalid or has expired', { code: 'INVALID_TOKEN' });

  user.passwordHash = await bcrypt.hash(req.body.password, 12);
  // Resetting via the emailed link also proves the email address.
  user.emailVerifiedAt ??= new Date();
  await user.save();
  await endAllSessions(user._id);
  clearSessionCookie(res);
  res.json({ message: 'Password updated. Please sign in with your new password.' });
}
