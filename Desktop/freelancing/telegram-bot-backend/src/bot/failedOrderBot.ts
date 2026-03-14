import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { env } from '../config/env';
import { prisma } from '../../lib/initiatePrisma';
import { logger } from '../utils/logger';
import { OrderStatus } from '../../generated/prisma/index.js';

/**
 * Failed Orders Bot
 *
 * This bot receives failed/manual order alerts sent by the main backend.
 * When the admin REPLIES to a specific failed-order message with "y",
 * the order is marked COMPLETED and the main success bot is notified.
 *
 * Map: Telegram message_id → orderId (so only the right reply approves the right order)
 */
const failedMessageMap = new Map<number, string>();

function getPlatformName(link: string): string {
    try {
        const hostname = new URL(link).hostname.replace('www.', '').replace('m.', '');
        const map: Record<string, string> = {
            'instagram.com': 'Instagram',
            'youtube.com': 'YouTube',
            'youtu.be': 'YouTube',
            'spotify.com': 'Spotify',
            'facebook.com': 'Facebook',
            'twitter.com': 'Twitter / X',
            'x.com': 'Twitter / X',
            'telegram.org': 'Telegram',
            't.me': 'Telegram',
            'netflix.com': 'Netflix',
            'primevideo.com': 'Amazon Prime',
        };
        return map[hostname] ?? hostname;
    } catch {
        return 'Unknown';
    }
}

export function createFailedOrderBot(): Telegraf {
    const bot = new Telegraf(env.TELEGRAM_FAILED_BOT_TOKEN);
    const failedChatId = parseInt(env.TELEGRAM_FAILED_CHAT_ID, 10);

    // ─── Group/Admin restriction middleware ────────────
    bot.use(async (ctx, next) => {
        const chatId = ctx.chat?.id;
        const username = ctx.from?.username ?? ctx.from?.first_name ?? 'unknown';

        if (chatId !== failedChatId) {
            logger.warn(`[FailedBot] ⛔ Unauthorized from chat ${chatId} (@${username})`);
            return;
        }

        logger.info(`[FailedBot] Incoming update from @${username} (chat: ${chatId}), type: ${ctx.updateType}`);
        await next();
    });

    // ─── /start ──────────────────────────────────────────────
    bot.command('start', async (ctx) => {
        await ctx.reply(
            '👋 <b>Failed Orders Bot</b>\n\n' +
            'When a failed order alert arrives here, <b>reply to it with "y"</b> to manually approve it.\n\n' +
            'The order will be marked <b>COMPLETED</b> and the main bot will be notified.\n\n' +
            '💰 <b>Type "( B )"</b> to check the balance of all connected SMM panels.',
            { parse_mode: 'HTML' }
        );
    });

    // ─── Listen for "y" replies ───────────────────────────────
    bot.on(message('text'), async (ctx) => {
        const msg = ctx.message;
        const text = msg.text.trim().toLowerCase();

        // Balance command: B, b, ( B ), ( b ), (B), (b)
        const isBalanceCmd = text === 'b' || text === '( b )' || text === '(b)';
        if (isBalanceCmd) {
            const { getFormattedBalances } = await import('./handlers/balance.handler');
            const balanceMsg = await getFormattedBalances();
            await ctx.reply(balanceMsg, { parse_mode: 'HTML' });
            logger.success(`[FailedBot] Handled balance command: "${text}"`);
            return;
        }

        // Must be a reply to another message with text "y"
        if (!('reply_to_message' in msg) || !msg.reply_to_message) return;
        if (text !== 'y') return;

        const originalMessageId = msg.reply_to_message.message_id;
        const orderId = failedMessageMap.get(originalMessageId);

        if (!orderId) {
            await ctx.reply('⚠️ Could not find the order for this message. It may have already been processed or the bot was restarted.');
            return;
        }

        try {
            const order = await prisma.order.findUnique({ where: { id: orderId } });

            if (!order) {
                await ctx.reply(`❌ Order <code>${orderId}</code> not found in database.`, { parse_mode: 'HTML' });
                return;
            }

            // Mark order COMPLETED
            await prisma.order.update({
                where: { id: orderId },
                data: { status: OrderStatus.COMPLETED },
            });

            // Remove from map to prevent duplicate approval
            failedMessageMap.delete(originalMessageId);

            logger.success(`[FailedBot] Order ${orderId} manually approved.`);

            await ctx.reply(
                `✅ <b>Order Manually Approved!</b>\n\n` +
                `🌐 <b>Platform:</b> ${getPlatformName(order.link)}\n` +
                `🆔 Order ID: <code>${orderId}</code>\n` +
                `📊 Qty: ${order.quantity} | 💰 ₹${order.amount}\n` +
                `🔗 ${order.link}`,
                { parse_mode: 'HTML', reply_parameters: { message_id: msg.message_id } }
            );

            // Notify the main success bot
            await notifyMainBot({
                orderId,
                serviceId: order.serviceId,
                link: order.link,
                quantity: order.quantity,
                amount: order.amount,
            });

        } catch (error) {
            logger.error(`[FailedBot] Error approving order ${orderId}:`, error);
            await ctx.reply(`❌ Failed: ${(error as Error).message}`);
        }
    });

    // ─── Error handler ───────────────────────────────────────
    bot.catch((err, ctx) => {
        logger.error(`[FailedBot] ❌ Error for ${ctx.updateType}:`, err);
    });

    return bot;
}

/**
 * Called by the main backend (or internal code) when a new failed order alert is sent.
 * Stores the message_id → orderId mapping so the "y" reply handler can find it.
 */
export function registerFailedOrderMessage(messageId: number, orderId: string): void {
    failedMessageMap.set(messageId, orderId);
    logger.info(`[FailedBot] Registered message ${messageId} → order ${orderId}`);
}

/**
 * Sends a failed order alert to the failed bot chat.
 * Returns the sent message_id so it can be registered in the map.
 */
export async function sendFailedOrderAlert(bot: Telegraf, params: {
    orderId: string;
    serviceId: number;
    link: string;
    quantity: number;
    amount: number;
    utr?: string;
    smmOrderId?: string;
    error: string;
    failedChatId: string;
}): Promise<number | null> {
    const message =
        `🚨 <b>MANUAL ORDER REQUIRED</b>\n` +
        `💳 Payment received — SMM failed!\n\n` +
        `🌐 <b>Platform:</b> ${getPlatformName(params.link)}\n` +
        `🆔 <b>Order ID:</b> <code>${params.orderId}</code>\n` +
        `📦 <b>Service ID:</b> ${params.serviceId}\n` +
        `🔗 <b>Link:</b> ${params.link}\n` +
        `📊 <b>Quantity:</b> ${params.quantity}\n` +
        `💰 <b>Amount:</b> ₹${params.amount}\n` +
        (params.utr ? `🏦 <b>UTR:</b> <code>${params.utr}</code>\n` : '') +
        (params.smmOrderId ? `🎯 <b>SMM Response:</b> ${params.smmOrderId}\n` : '') +
        `❌ <b>Error:</b> ${params.error}\n` +
        `🕐 <b>Time:</b> ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}\n\n` +
        `⚡ <b>Reply "y" to this message to approve manually.</b>`;

    try {
        const sent = await bot.telegram.sendMessage(params.failedChatId, message, { parse_mode: 'HTML' });
        registerFailedOrderMessage(sent.message_id, params.orderId);
        return sent.message_id;
    } catch (error) {
        logger.error('[FailedBot] Failed to send alert:', error);
        return null;
    }
}

/**
 * Notifies the main admin bot about a manually approved order.
 */
async function notifyMainBot(params: {
    orderId: string;
    serviceId: number;
    link: string;
    quantity: number;
    amount: number;
}): Promise<void> {
    const mainBotToken = env.TELEGRAM_BOT_TOKEN;
    const mainChatId = env.TELEGRAM_ADMIN_CHAT_ID;

    if (!mainBotToken || !mainChatId) return;

    const mainBot = new Telegraf(mainBotToken);
    const message =
        `✅ <b>ORDER MANUALLY APPROVED</b>\n\n` +
        `🌐 <b>Platform:</b> ${getPlatformName(params.link)}\n` +
        `🆔 <b>Order ID:</b> <code>${params.orderId}</code>\n` +
        `📦 <b>Service ID:</b> ${params.serviceId}\n` +
        `🔗 <b>Link:</b> ${params.link}\n` +
        `📊 <b>Quantity:</b> ${params.quantity}\n` +
        `💰 <b>Amount:</b> ₹${params.amount}\n` +
        `🎯 <b>SMM Order:</b> MANUAL\n` +
        `🕐 <b>Time:</b> ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

    try {
        await mainBot.telegram.sendMessage(mainChatId, message, { parse_mode: 'HTML' });
        logger.info(`[FailedBot] Notified main bot for approved order ${params.orderId}`);
    } catch (error) {
        logger.error('[FailedBot] Failed to notify main bot:', error);
    }
}
