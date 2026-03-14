import { Router } from 'express';
import { getServices, getBalance, getSmmOrderStatus } from '../controllers/ssm.controller';

const router = Router();

/**
 * GET /api/ssm/services?panel=SUPPORTIVE_SMM&category=Instagram
 */
router.get('/services', getServices);

/**
 * GET /api/ssm/balance?panel=SUPPORTIVE_SMM
 */
router.get('/balance', getBalance);

/**
 * GET /api/ssm/orders/:smmOrderId/status?panel=SUPPORTIVE_SMM
 */
router.get('/orders/:smmOrderId/status', getSmmOrderStatus);

export default router;
