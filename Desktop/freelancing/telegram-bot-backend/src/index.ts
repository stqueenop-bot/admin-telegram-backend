import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { prisma } from '../lib/initiatePrisma';
import { createBot } from './bot/bot';
import { createFailedOrderBot } from './bot/failedOrderBot';
import { logger } from './utils/logger';
import { errorHandler } from './middleware/errorHandler';
import orderRoutes from './routes/order.routes';
import bannerRoutes from './routes/banner.routes';
import offerRoutes from './routes/offer.routes';
import ssmRoutes from './routes/ssm.routes';
import spendRoutes from './routes/spend.routes';
import authRoutes from './routes/auth.routes';
import dashboardRoutes from './routes/dashboard.routes';

const PORT = parseInt(env.PORT, 10);

async function main() {
    logger.info('🚀 Starting Telegram Bot Backend...');

    // 1. Connect to PostgreSQL via Prisma
    try {
        await prisma.$connect();
        logger.success('✅ PostgreSQL connected');
    } catch (error) {
        logger.error('❌ PostgreSQL connection failed:', error);
        process.exit(1);
    }

    // 2. Start Telegram bots (long-polling)
    const bot = createBot();
    const failedBot = createFailedOrderBot();
    try {
        bot.launch();
        logger.success('✅ Main Telegram bot started (long-polling)');
        failedBot.launch();
        logger.success('✅ Failed orders bot started (long-polling) — reply "y" to approve');
    } catch (error) {
        logger.error('❌ Telegram bot launch failed:', error);
        process.exit(1);
    }

    // 3. Start Express server with admin APIs
    const app = express();
    app.use(helmet());
    app.use(cors({
        origin: process.env.ALLOWED_ORIGINS?.split(',') ?? '*',
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        allowedHeaders: ['Content-Type', 'Authorization'],
    }));
    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

    // ── Health Check ──
    app.get('/health', (_req, res) => {
        res.json({
            success: true,
            message: 'Telegram Bot Backend is healthy',
            data: {
                status: 'ok',
                environment: env.NODE_ENV,
                timestamp: new Date().toISOString(),
            },
        });
    });

    // ── Admin API Routes ──
    app.use('/api/orders', orderRoutes);
    app.use('/api/banners', bannerRoutes);
    app.use('/api/offers', offerRoutes);
    app.use('/api/ssm', ssmRoutes);
    app.use('/api/spends', spendRoutes);
    app.use('/api/auth', authRoutes);
    app.use('/api/dashboard', dashboardRoutes);

    // ── 404 Handler ──
    app.use((_req, res) => {
        res.status(404).json({ success: false, message: 'Route not found' });
    });

    // ── Global Error Handler ──
    app.use(errorHandler);

    const server = app.listen(PORT, () => {
        logger.success(`✅ Server running at http://localhost:${PORT}`);
        logger.info('📋 API Endpoints:');
        logger.info(`   GET  /health`);
        logger.info(`   POST /api/orders          ← Create order`);
        logger.info(`   GET  /api/orders           ← List orders`);
        logger.info(`   GET  /api/orders/:id       ← Get order`);
        logger.info(`   GET  /api/banners          ← List banners`);
        logger.info(`   POST /api/banners          ← Create banner`);
        logger.info(`   PATCH /api/banners/:id     ← Update banner`);
        logger.info(`   DELETE /api/banners/:id    ← Delete banner`);
        logger.info(`   GET  /api/offers           ← Get active offer`);
        logger.info(`   GET  /api/offers/all       ← All offers`);
        logger.info(`   POST /api/offers           ← Create offer`);
        logger.info(`   DELETE /api/offers/:id     ← Delete offer`);
        logger.info(`   GET  /api/ssm/services     ← SMM services`);
        logger.info(`   GET  /api/ssm/balance      ← SMM balance`);
        logger.info(`   GET  /api/ssm/orders/:id/status ← SMM order status`);
        logger.info('');
        logger.info('🤖 Bot Commands:');
        logger.info('   Main bot: /start, /help, <link> <qty>, today, yesterday');
        logger.info('   Failed bot: reply "y" to any failed order alert to approve it');
    });

    // Graceful shutdown
    const shutdown = async (signal: string) => {
        logger.warn(`\n[${signal}] Shutting down gracefully...`);

        bot.stop(signal);
        failedBot.stop(signal);
        logger.info('Telegram bots stopped');

        server.close(async () => {
            logger.info('Express server closed');
            await prisma.$disconnect();
            logger.info('PostgreSQL disconnected');
            process.exit(0);
        });

        setTimeout(() => {
            logger.error('Forced shutdown after 10s timeout');
            process.exit(1);
        }, 10000);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    process.on('unhandledRejection', (reason) => {
        logger.error('Unhandled Promise Rejection:', reason);
    });

    process.on('uncaughtException', (error) => {
        logger.error('Uncaught Exception:', error);
        process.exit(1);
    });
}

main();
