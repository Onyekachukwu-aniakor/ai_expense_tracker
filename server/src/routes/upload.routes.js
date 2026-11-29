// /api/uploads — receipts, company logos, profile photos (signed in).
import express, { Router } from 'express';
import { z } from 'zod';
import * as uploads from '../controllers/upload.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectId, idParam } from '../validators/common.js';

const kind = z.enum(['receipt', 'logo', 'avatar']);
const router = Router();
router.use(requireAuth);

router.post(
  '/signature',
  validate({ body: z.object({ kind, workspaceId: objectId.optional(), contentType: z.string().min(1).max(100), bytes: z.number().int().positive() }) }),
  uploads.getSignature,
);
// Local storage: the file is the raw request body (Content-Type = the file's type).
router.post(
  '/',
  express.raw({ type: () => true, limit: '4mb' }),
  validate({ query: z.object({ kind, workspaceId: objectId.optional() }) }),
  uploads.uploadLocal,
);
router.post('/confirm', validate({ body: z.object({ kind, workspaceId: objectId.optional(), publicId: z.string().min(1).max(300) }) }), uploads.confirmCloudinary);
router.get('/:uploadId', validate({ params: idParam('uploadId') }), uploads.getUpload);
router.get('/:uploadId/file', validate({ params: idParam('uploadId') }), uploads.getFile);

export default router;
