import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { handleOrderMessage } from './handlers/order.handler';
import { handleConfirmation } from './handlers/confirm.handler';
import { handleReportCommand } from './handlers/report.handler';
import { SERVICES } from './constants';

/**
 * Create and configure the Telegram bot.
 * Restricted to TELEGRAM_ADMIN_CHAT_ID only.
 */
export function createBot(): Telegraf {
    const bot = new Telegraf(env.TELEGRAM_BOT_TOKEN);
    const adminChatId = parseInt(env.TELEGRAM_ADMIN_CHAT_ID, 10);

    // ─── Group/Admin restriction middleware ────────────
    bot.use(async (ctx, next) => {
        const chatId = ctx.chat?.id;
        const username = ctx.from?.username ?? ctx.from?.first_name ?? 'unknown';

        if (chatId !== adminChatId) {
            logger.warn(`[Bot] ⛔ Unauthorized access from @${username} (chat: ${chatId})`);
            return; // Ignore unauthorized messages
        }

        logger.info(`[Bot] Incoming update from @${username} (chat: ${chatId}), type: ${ctx.updateType}`);
        await next();
    });

    // ─── /start command ──────────────────────────────
    bot.command('start', async (ctx) => {
        logger.info(`[Bot] /start command received from chat ${ctx.chat.id}`);

        const helpText =
            `🤖 SMM Order Bot\n\n` +
            `📦 PLACE AN ORDER:\n` +
            `Send: <instagram_link> <quantity>\n\n` +
            `Example:\n` +
            `https://instagram.com/reel/abc123 5000\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `📋 AVAILABLE SERVICES:\n\n` +
            SERVICES.map((s) =>
                `• ${s.name} (${s.linkTypes.join('/')})\n` +
                `  Quantities: ${s.allowedQuantities.join(', ')}\n` +
                `  Panel: ${s.panelDisplayName}`
            ).join('\n\n') +
            `\n\n━━━━━━━━━━━━━━\n` +
            `📊 REPORTS:\n` +
            `today → Today's collection report\n` +
            `yesterday → Yesterday's collection report\n\n` +
            `💰 PANEL BALANCE:\n` +
            `( B ) → Check all SMM panel balances\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `💡 The bot auto-detects the service type from the link format.`;

        await ctx.reply(helpText);
        logger.success(`[Bot] Sent /start response to chat ${ctx.chat.id}`);
    });

    // ─── /help command ───────────────────────────────
    bot.command('help', async (ctx) => {
        logger.info(`[Bot] /help command received from chat ${ctx.chat.id}`);

        await ctx.reply(
            `📖 BOT COMMANDS\n\n` +
            `/start  → Welcome & service list\n` +
            `/help   → This help message\n\n` +
            `📦 Order: <link> <quantity>\n` +
            `📊 Report: today / yesterday\n` +
            `💰 Balance: ( B )\n\n` +
            `After placing an order, reply Y to confirm or N to cancel.`
        );
        logger.success(`[Bot] Sent /help response to chat ${ctx.chat.id}`);
    });

    // ─── Handle all text messages ────────────────────
    bot.on(message('text'), async (ctx) => {
        const text = ctx.message.text.trim();
        logger.info(`[Bot] 💬 Message from chat ${ctx.chat.id}: "${text}"`);

        // 1. Check if it's a balance command
        const isBalanceCmd = text.toLowerCase() === 'b' || text.toLowerCase() === '( b )' || text.toLowerCase() === '(b)';
        if (isBalanceCmd) {
            const { getFormattedBalances } = await import('./handlers/balance.handler');
            const balanceMsg = await getFormattedBalances();
            await ctx.reply(balanceMsg, { parse_mode: 'HTML' });
            logger.success(`[Bot] Handled balance command: "${text}"`);
            return;
        }

        // 2. Check if it's a report command
        const isReport = await handleReportCommand(ctx);
        if (isReport) {
            logger.success(`[Bot] Handled as report command: "${text}"`);
            return;
        }

        // 2. Check if it's a Y/N confirmation
        const isConfirm = await handleConfirmation(ctx);
        if (isConfirm) {
            logger.success(`[Bot] Handled as confirmation: "${text}"`);
            return;
        }

        // 3. Try to parse as an order
        logger.debug(`[Bot] Attempting to parse as order: "${text}"`);
        await handleOrderMessage(ctx);
    });

    // ─── Error handler ───────────────────────────────
    bot.catch((err, ctx) => {
        logger.error(`[Bot] ❌ Error for ${ctx.updateType}:`, err);
    });

    return bot;
}
