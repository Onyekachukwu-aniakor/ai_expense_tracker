import { Router } from 'express';
import mongoose from 'mongoose';
import authRoutes from './auth.routes.js';
import meRoutes from './me.routes.js';
import workspaceRoutes from './workspace.routes.js';
import uploadRoutes from './upload.routes.js';
import * as workspaces from '../controllers/workspace.controller.js';
import * as members from '../controllers/member.controller.js';
import { startDemo, switchDemoRole } from '../controllers/demo.controller.js';
import { z } from 'zod';
import { requireCronSecret, runDaily } from '../controllers/cron.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { createWorkspaceSchema } from '../validators/workspace.validators.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', time: new Date() });
});

router.use('/auth', authRoutes);
router.use('/me', meRoutes);
router.use('/uploads', uploadRoutes);

router.get('/workspaces', requireAuth, workspaces.listWorkspaces);
router.post('/workspaces', requireAuth, validate({ body: createWorkspaceSchema }), workspaces.createWorkspace);
router.use('/w/:workspaceId', workspaceRoutes);

// Invite links (scope §4): preview is public, accepting needs the invited person signed in.
router.get('/invites/:token', rateLimit('invite', { max: 30, windowMinutes: 15 }), members.previewInvite);
router.post('/invites/:token/accept', requireAuth, members.acceptInvite);

router.post('/demo/start', rateLimit('demo', { max: 10, windowMinutes: 60 }), startDemo);
router.post('/demo/switch-role', requireAuth, validate({ body: z.object({ role: z.enum(['member', 'line_manager', 'finance']) }) }), switchDemoRole);

router.get('/cron/daily', requireCronSecret, runDaily); // Vercel Cron sends GET
router.post('/cron/daily', requireCronSecret, runDaily);

export default router;
