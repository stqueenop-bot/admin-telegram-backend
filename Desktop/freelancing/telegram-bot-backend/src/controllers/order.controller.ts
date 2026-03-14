import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/initiatePrisma';
import { logger } from '../utils/logger';
import { ApiResponse } from '../types';
import { OrderStatus } from '../../generated/prisma/index.js';

// ===================== Validation Schemas =====================

export const createOrderSchema = z.object({
    serviceId: z.number().int().positive('serviceId must be a positive integer'),
    link: z.string().url('link must be a valid URL'),
    quantity: z.number().int().min(1, 'quantity must be at least 1'),
    amount: z.number().min(0, 'amount must be non-negative'),
    serviceCategory: z.string().optional(),
    customerMobile: z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian mobile number').optional(),
    remark: z.string().max(200).optional(),
    userId: z.string().uuid().optional(),
});

// ===================== Controllers =====================

/**
 * POST /api/orders
 * Create a new SMM order (admin manual order — no payment flow).
 */
export async function createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const body = req.body as z.infer<typeof createOrderSchema>;
        const { serviceId, link, quantity, amount, serviceCategory, customerMobile, remark, userId } = body;

        const order = await prisma.order.create({
            data: {
                serviceId,
                link,
                quantity,
                amount,
                remark: remark ?? `Admin: ${serviceCategory ?? 'manual'}`,
                userId: userId ?? null,
                status: OrderStatus.PENDING,
            },
        });

        logger.info(`[OrderController] Created order: ${order.id}`);

        const response: ApiResponse = {
            success: true,
            message: 'Order created successfully',
            data: {
                orderId: order.id,
                serviceId: order.serviceId,
                link: order.link,
                quantity: order.quantity,
                amount: order.amount,
                status: order.status,
                createdAt: order.createdAt,
            },
        };

        res.status(201).json(response);
    } catch (error) {
        next(error);
    }
}

/**
 * GET /api/orders
 * List all orders with pagination.
 */
export async function getOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const page = parseInt(String(req.query.page ?? '1'), 10);
        const limit = Math.min(parseInt(String(req.query.limit ?? '20'), 10), 100);
        const skip = (page - 1) * limit;
        const statusQuery = req.query.status as string | undefined;
        const status = statusQuery as OrderStatus | undefined;

        const [orders, total] = await Promise.all([
            prisma.order.findMany({
                where: status ? { status } : undefined,
                include: { payment: true, smmOrder: true },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            prisma.order.count({ where: status ? { status } : undefined }),
        ]);

        const response: ApiResponse = {
            success: true,
            message: 'Orders retrieved',
            data: {
                orders,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                },
            },
        };

        res.json(response);
    } catch (error) {
        next(error);
    }
}

/**
 * GET /api/orders/:id
 * Get a single order with full details.
 */
export async function getOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const id = String(req.params.id);

        const order = await prisma.order.findUnique({
            where: { id },
            include: { payment: true, smmOrder: true, user: true },
        });

        if (!order) {
            res.status(404).json({ success: false, message: 'Order not found' });
            return;
        }

        res.json({ success: true, message: 'Order retrieved', data: order });
    } catch (error) {
        next(error);
    }
}
