import { Context } from 'telegraf';
import { detectInstagramLinkType } from '../../services/instagram.util';
import {
    findServiceForOrder,
    getServicesForLinkType,
    formatAllowedQuantities,
    ServiceConfig,
} from '../constants';
import { logger } from '../../utils/logger';

/**
 * Pending order waiting for Y/N confirmation.
 * Keyed by chat ID.
 */
export interface PendingOrder {
    link: string;
    quantity: number;
    service: ServiceConfig;
    linkType: string;
    timestamp: number;
    commandMessageId?: number;
    promptMessageId?: number;
}

/** In-memory store for pending confirmations. Key = chatId */
export const pendingOrders = new Map<number, PendingOrder>();

// Auto-expire pending orders after 5 minutes
const PENDING_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Handle incoming text messages that look like order requests.
 * Format: <instagram_link> <quantity>
 */
export async function handleOrderMessage(ctx: Context): Promise<void> {
    const text = (ctx.message && 'text' in ctx.message) ? ctx.message.text?.trim() : '';
    const messageId = ctx.message?.message_id;
    if (!text) return;

    // Parse: <link> <quantity>
    const parts = text.split(/\s+/);
    if (parts.length !== 2) return; // Not an order message, ignore silently

    const [link, qtyStr] = parts;
    const quantity = parseInt(qtyStr, 10);

    if (isNaN(quantity) || quantity <= 0) return; // Not a valid order format

    // Check if it's an Instagram URL
    let linkUrl: URL;
    try {
        linkUrl = new URL(link);
        if (!linkUrl.hostname.replace('www.', '').includes('instagram.com')) {
            return; // Not Instagram, ignore
        }
    } catch {
        return; // Invalid URL, ignore
    }

    // Detect link type
    const linkType = detectInstagramLinkType(link);
    if (linkType === 'unknown') {
        await ctx.reply(
            '❌ Could not detect the type of Instagram link.\n\n' +
            'Supported links:\n' +
            '• Profile URL → Followers\n' +
            '• Reel URL → Reel Views\n' +
            '• Post URL → Likes'
        );
        return;
    }

    // Find matching service
    const service = findServiceForOrder(linkType, quantity);
    if (!service) {
        const available = getServicesForLinkType(linkType);
        if (available.length === 0) {
            await ctx.reply(
                `❌ No services available for ${linkType} links.`
            );
            return;
        }

        await ctx.reply(
            `❌ Invalid quantity: ${quantity}\n\n` +
            `Available quantities for ${linkType} links:\n` +
            formatAllowedQuantities(available)
        );
        return;
    }

    // Store pending order
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    // Send confirmation prompt
    const confirmMsg =
        `📦 ORDER CONFIRMATION\n\n` +
        `Service : ${service.name}\n` +
        `Link    : ${link}\n` +
        `Quantity: ${quantity}\n\n` +
        `━━━━━━━━━━━━━━\n` +
        `Panel   : ${service.panelDisplayName}\n` +
        `Service ID: ${service.serviceId}\n\n` +
        `Are you sure you want to place this order?\n\n` +
        `Reply with:\n` +
        `Y → Confirm\n` +
        `N → Cancel`;

    const sentPrompt = await ctx.reply(confirmMsg);

    pendingOrders.set(chatId, {
        link,
        quantity,
        service,
        linkType,
        timestamp: Date.now(),
        commandMessageId: messageId,
        promptMessageId: sentPrompt.message_id,
    });

    // Auto-expire after timeout
    setTimeout(() => {
        const pending = pendingOrders.get(chatId);
        if (pending && Date.now() - pending.timestamp >= PENDING_TIMEOUT_MS) {
            pendingOrders.delete(chatId);
        }
    }, PENDING_TIMEOUT_MS);

    logger.info(`[Bot] Order request from chat ${chatId}: ${service.name} x${quantity} → ${service.panel}`);
}
