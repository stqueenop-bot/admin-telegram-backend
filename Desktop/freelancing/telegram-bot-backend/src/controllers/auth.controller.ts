import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/initiatePrisma';
import { logger } from '../utils/logger';
import { ApiResponse } from '../types';

const loginSchema = z.object({
    email: z.string().email('Invalid email'),
});

/**
 * POST /api/auth/login
 * Validate email exists in AdminEmail table.
 */
export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { email } = loginSchema.parse(req.body);

        const admin = await prisma.adminEmail.findUnique({
            where: { email: email.toLowerCase() },
        });

        if (!admin) {
            logger.warn(`[Auth] Login denied for: ${email}`);
            res.status(401).json({
                success: false,
                message: 'Access denied. This email is not authorized.',
            });
            return;
        }

        logger.success(`[Auth] Login successful: ${email}`);
        res.json({
            success: true,
            message: 'Login successful',
            data: { email: admin.email, id: admin.id },
        });
    } catch (error) {
        next(error);
    }
}

/**
 * GET /api/auth/check
 * Health check / session validation.
 */
export async function authCheck(_req: Request, res: Response): Promise<void> {
    res.json({ success: true, message: 'Auth service running' });
}

export { loginSchema };
