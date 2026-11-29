import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { emailOnlySchema, loginSchema, registerSchema, resetPasswordSchema, tokenSchema } from '../validators/auth.validators.js';

const router = Router();

router.post('/register', rateLimit('register', { max: 5, windowMinutes: 60 }), validate({ body: registerSchema }), auth.register);
router.post('/verify-email', rateLimit('verify', { max: 10, windowMinutes: 15 }), validate({ body: tokenSchema }), auth.verifyEmail);
router.post('/resend-verification', rateLimit('resend', { max: 3, windowMinutes: 15 }), validate({ body: emailOnlySchema }), auth.resendVerification);
router.post('/login', rateLimit('login', { max: 10, windowMinutes: 15 }), validate({ body: loginSchema }), auth.login);
router.post('/logout', auth.logout);
router.post('/logout-all', requireAuth, auth.logoutAll);
router.post('/forgot-password', rateLimit('forgot', { max: 5, windowMinutes: 15 }), validate({ body: emailOnlySchema }), auth.forgotPassword);
router.post('/reset-password', rateLimit('reset', { max: 10, windowMinutes: 15 }), validate({ body: resetPasswordSchema }), auth.resetPassword);

export default router;
