import { z } from 'zod';

// Short list of the most common passwords (scope §5). Extend as needed.
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop',
  'iloveyou', 'letmein1', 'welcome1', 'admin123', 'abc12345', '11111111', '00000000', 'football', 'baseball',
  'sunshine', 'princess', 'passw0rd', 'trustno1', 'whatever', 'starwars', 'liverpool', 'arsenal1', 'chelsea1',
]);

export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), 'This password is too common');

const email = z.email('Enter a valid email address').trim().toLowerCase();
const name = z.string().trim().min(1, 'Required').max(60);

export const registerSchema = z
  .object({
    firstName: name,
    lastName: name,
    email,
    password,
    accountType: z.enum(['individual', 'company']),
    companyName: z.string().trim().max(100).optional(),
  })
  .refine((d) => d.accountType !== 'company' || (d.companyName && d.companyName.length > 0), {
    path: ['companyName'],
    message: 'Company name is required for a company account',
  });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Required') });
export const emailOnlySchema = z.object({ email });
export const tokenSchema = z.object({ token: z.string().min(10, 'Invalid token') });
export const resetPasswordSchema = z.object({ token: z.string().min(10, 'Invalid token'), password });

export const updateMeSchema = z
  .object({
    firstName: name.optional(),
    lastName: name.optional(),
    timezone: z.string().min(1).max(60).optional(),
    dateFormat: z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']).optional(),
    notificationPrefs: z
      .record(z.string(), z.object({ inApp: z.boolean().optional(), email: z.boolean().optional(), threshold: z.number().int().min(100).max(100_000_000).optional() }).strict())
      .optional(),
    avatarUploadId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
    onboarded: z.literal(true).optional(),
    lastWorkspaceId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  })
  .strict();

export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: password });
export const deleteMeSchema = z.object({ password: z.string().min(1, 'Enter your password to confirm') });
