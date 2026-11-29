import { Router } from 'express';
import * as me from '../controllers/me.controller.js';
import { blockDemo, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { changePasswordSchema, deleteMeSchema, updateMeSchema } from '../validators/auth.validators.js';

const router = Router();
router.use(requireAuth);

router.get('/', me.getMe);
router.patch('/', validate({ body: updateMeSchema }), me.updateMe);
router.post('/password', blockDemo, validate({ body: changePasswordSchema }), me.changePassword);
router.delete('/', blockDemo, validate({ body: deleteMeSchema }), me.deleteMe);

export default router;
