import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../lib/initiatePrisma';
import { ApiResponse } from '../types';

/**
 * GET /api/dashboard/stats
 * Dashboard overview: total orders, revenue, active APIs count, recent orders.
 */
export async function getDashboardStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const [totalOrders, recentOrders, revenueResult] = await Promise.all([
            prisma.order.count(),
            prisma.order.findMany({
                orderBy: { createdAt: 'desc' },
                take: 5,
                include: { payment: true, smmOrder: true },
            }),
            prisma.payment.aggregate({
                where: { status: 'SUCCESS' },
                _sum: { amount: true },
            }),
        ]);

        const totalRevenue = revenueResult._sum.amount ?? 0;

        const response: ApiResponse = {
            success: true,
            message: 'Dashboard stats retrieved',
            data: {
                totalOrders,
                totalRevenue,
                activeApis: 2, // Static as requested
                telegramBots: 1, // Static
                recentOrders,
            },
        };

        res.json(response);
    } catch (error) {
        next(error);
    }
}
