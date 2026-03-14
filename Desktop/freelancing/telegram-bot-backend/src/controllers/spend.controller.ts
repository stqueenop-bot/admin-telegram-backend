import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/initiatePrisma';
import { logger } from '../utils/logger';
import { ApiResponse } from '../types';

const createSpendSchema = z.object({
    category: z.enum(['supportive_smm', 'ind_smm', 'ads']),
    amount: z.number().positive('Amount must be positive'),
    note: z.string().max(500).optional(),
    date: z.coerce.date(),
});

/**
 * GET /api/spends?date=2024-03-09
 * List all spends, optionally filtered by date.
 */
export async function getSpends(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const dateStr = req.query.date as string | undefined;
        let where = {};

        if (dateStr) {
            const filterDate = new Date(dateStr);
            const nextDay = new Date(filterDate);
            nextDay.setDate(nextDay.getDate() + 1);
            where = {
                date: {
                    gte: filterDate,
                    lt: nextDay,
                },
            };
        }

        const spends = await prisma.spend.findMany({
            where,
            orderBy: { date: 'desc' },
        });

        res.json({
            success: true,
            message: 'Spends retrieved',
            data: spends,
        });
    } catch (error) {
        next(error);
    }
}

/**
 * POST /api/spends
 * Create a new spend entry.
 */
export async function createSpend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const data = createSpendSchema.parse(req.body);

        const spend = await prisma.spend.create({
            data: {
                category: data.category,
                amount: data.amount,
                note: data.note,
                date: data.date,
            },
        });

        logger.info(`[SpendController] Created spend: ${spend.id} — ${spend.category} $${spend.amount}`);

        res.status(201).json({
            success: true,
            message: 'Spend created',
            data: spend,
        });
    } catch (error) {
        next(error);
    }
}

export { createSpendSchema };
