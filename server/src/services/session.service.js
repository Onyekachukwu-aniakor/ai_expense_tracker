import { env } from '../config/env.js';
import { Session } from '../models/index.js';
import { randomToken, hashToken } from '../utils/tokens.js';

export const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 30;

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction, // Secure cookies need HTTPS; localhost dev uses http
  sameSite: 'lax',
  path: '/',
});

/** Creates a DB session and sets the httpOnly cookie on the response. */
export async function startSession(req, res, userId, { days = SESSION_DAYS } = {}) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await Session.create({
    tokenHash: hashToken(token),
    userId,
    userAgent: req.get('user-agent') ?? '',
    ip: req.ip ?? '',
    expiresAt,
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), expires: expiresAt });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

export const endAllSessions = (userId) => Session.deleteMany({ userId });
