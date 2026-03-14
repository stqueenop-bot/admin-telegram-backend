import { Router } from 'express';
import { createOrder, getOrder, getOrders, createOrderSchema } from '../controllers/order.controller';
import { validate } from '../middleware/validate';

const router = Router();

/**
 * POST /api/orders
 * Create a new order (admin — no payment flow).
 */
router.post('/', validate(createOrderSchema), createOrder);

/**
 * GET /api/orders
 * List all orders with pagination.
 */
router.get('/', getOrders);

/**
 * GET /api/orders/:id
 * Get single order with full details.
 */
router.get('/:id', getOrder);

export default router;
