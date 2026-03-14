import { Router } from 'express';
import { getSpends, createSpend, createSpendSchema } from '../controllers/spend.controller';
import { validate } from '../middleware/validate';

const router = Router();

router.get('/', getSpends);
router.post('/', validate(createSpendSchema), createSpend);

export default router;
