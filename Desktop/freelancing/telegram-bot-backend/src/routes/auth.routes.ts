import { Router } from 'express';
import { login, authCheck, loginSchema } from '../controllers/auth.controller';
import { validate } from '../middleware/validate';

const router = Router();

router.post('/login', validate(loginSchema), login);
router.get('/check', authCheck);

export default router;
