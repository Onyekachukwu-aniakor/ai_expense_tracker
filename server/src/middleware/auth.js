import { Session, User } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { hashToken } from '../utils/tokens.js';
import { SESSION_COOKIE } from '../services/session.service.js';

/** Requires a valid session cookie. Sets req.user (Mongoose doc) and req.sessionId. */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) throw new HttpError(401, 'Not signed in');

  const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) throw new HttpError(401, 'Session expired, please sign in again');

  const user = await User.findById(session.userId);
  if (!user) throw new HttpError(401, 'Account no longer exists');

  req.user = user;
  req.sessionId = session._id;
  next();
}

/** Blocks demo users from account-level changes (scope §12). Use after requireAuth. */
export function blockDemo(req, _res, next) {
  if (req.user?.isDemo) throw new HttpError(403, 'Not available in the demo', { code: 'DEMO_RESTRICTED' });
  next();
}
