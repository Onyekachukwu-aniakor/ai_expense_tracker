import { RateLimit } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';

/**
 * Fixed-window rate limit stored in MongoDB.
 *   rateLimit('login', { max: 10, windowMinutes: 15 })
 * The key is the action plus the client IP (and email, when the body has one).
 */
export const rateLimit =
  (action, { max, windowMinutes }) =>
  async (req, res, next) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    const key = `${action}:${req.ip}${email ? `:${email}` : ''}`;
    const now = new Date();

    // Window expired but the TTL monitor (runs ~every 60 s) hasn't removed it yet.
    await RateLimit.deleteOne({ _id: key, expiresAt: { $lte: now } });

    const entry = await RateLimit.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + windowMinutes * 60_000) } },
      { upsert: true, returnDocument: 'after' },
    );

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.expiresAt - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      throw new HttpError(429, 'Too many attempts. Please try again later.', { code: 'RATE_LIMITED' });
    }
    next();
  };
