import { env } from '../config/env.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * CSRF protection alongside the SameSite cookie: browser requests that change
 * data must come from an allowed origin. Requests with no Origin header (Postman,
 * curl, server-to-server) are allowed because they can't carry a victim's cookie
 * from another site.
 */
export function originCheck(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && !env.allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'Request origin not allowed');
  }
  next();
}
