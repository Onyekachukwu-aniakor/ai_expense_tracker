import { z } from 'zod';

// Mirrors server/src/validators/auth.validators.js so mistakes show before the request.
// The server still checks everything (including the common-password list).

export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

export const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be 128 characters or fewer');

/** 0–4 score for the strength meter on the register and reset forms. */
export function passwordScore(p = '') {
  if (!p) return 0;
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
  return p.length < 8 ? Math.min(score, 1) : score;
}

export const STRENGTH = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'];
