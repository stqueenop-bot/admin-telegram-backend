import { Context } from 'telegraf';
import { pendingOrders } from './order.handler';
import { prisma } from '../../../lib/initiatePrisma';
import { smmService } from '../../services/smm.service';
import { logger } from '../../utils/logger';
import { OrderStatus, PaymentStatus, SmmProvider } from '../../../generated/prisma/index.js';

/**
 * Handle Y (confirm) or N (cancel) replies.
 */
export async function handleConfirmation(ctx: Context): Promise<boolean> {
    const text = (ctx.message && 'text' in ctx.message) ? ctx.message.text?.trim().toUpperCase() : '';
    if (!text) return false;

    const chatId = ctx.chat?.id;
    if (!chatId) return false;

    // Only handle Y or N when there's a pending order
    if (text !== 'Y' && text !== 'N') return false;

    const pending = pendingOrders.get(chatId);
    if (!pending) {
        // No pending order — not a confirmation reply
        return false;
    }

    // Remove pending regardless of Y or N
    pendingOrders.delete(chatId);

    // ─── CANCEL ──────────────────────────────────────
    if (text === 'N') {
        await ctx.reply(
            `❌ ORDER CANCELLED\n\n` +
            `The order was not confirmed.\n` +
            `No request has been sent to the panel.`
        );
        logger.info(`[Bot] Order cancelled by chat ${chatId}`);
        return true;
    }

    // ─── CONFIRM ─────────────────────────────────────
    if (text === 'Y') {
        // Attempt to clean up messages (Selective)
        try {
            if (pending.commandMessageId) {
                await ctx.deleteMessage(pending.commandMessageId).catch(() => {});
            }
            if (pending.promptMessageId) {
                await ctx.deleteMessage(pending.promptMessageId).catch(() => {});
            }
            // Note: ctx.message is the "Y" reply, we keep it as requested.
        } catch (err) {
            logger.warn(`[Bot] Failed to delete messages during confirmation:`, err);
        }
    }

    try {
        const provider = pending.service.panel === 'IND_SMM' ? SmmProvider.IND : SmmProvider.SUPPORTIVE;
        const zapupiOrderId = `BOT-${Date.now()}`;

        // 1. Create Order and Payment record using nested create (more efficient than interactive transaction)
        const order = await prisma.order.create({
            data: {
                serviceId: pending.service.serviceId,
                link: pending.link,
                quantity: pending.quantity,
                amount: 0, // Bot orders — no external payment flow
                status: OrderStatus.PROCESSING,
                provider,
                remark: `Bot: ${pending.service.name} via ${pending.service.panelDisplayName}`,
                payment: {
                    create: {
                        zapupiOrderId,
                        amount: 0,
                        status: PaymentStatus.SUCCESS,
                        customerMobile: 'ADMIN_BOT',
                        utr: 'MANUAL',
                    },
                },
            },
        });

        logger.info(`[Bot] Created order: ${order.id} (Manual Bot Order)`);

        // 2. Call SMM panel API
        let smmOrderId: number | null = null;
        let smmError: string | null = null;

        try {
            const result = await smmService.placeOrder({
                panel: pending.service.panel,
                serviceId: pending.service.serviceId,
                link: pending.link,
                quantity: pending.quantity,
            });
            smmOrderId = result.orderId;
        } catch (err) {
            smmError = (err as Error).message;
            logger.error(`[Bot] SMM order failed for order ${order.id}:`, smmError);
        }

        // 3. Create SmmOrder record
        await prisma.smmOrder.create({
            data: {
                orderId: order.id,
                smmOrderId: smmOrderId ? String(smmOrderId) : null,
                serviceId: pending.service.serviceId,
                link: pending.link,
                quantity: pending.quantity,
                status: smmError ? OrderStatus.FAILED : OrderStatus.PROCESSING,
                errorMsg: smmError,
            },
        });

        // 4. Update order status if SMM failed
        if (smmError) {
            await prisma.order.update({
                where: { id: order.id },
                data: { status: OrderStatus.FAILED },
            });

            await ctx.reply(
                `🚨 ORDER FAILED\n\n` +
                `Service : ${pending.service.name}\n` +
                `Error   : ${smmError}\n\n` +
                `━━━━━━━━━━━━━━\n` +
                `Order ID : #${order.id.substring(0, 8).toUpperCase()}\n` +
                `The order was saved but the panel returned an error.`
            );
            return true;
        }

        // 5. Success!
        await ctx.reply(
            `✅ ORDER PLACED SUCCESSFULLY\n\n` +
            `Service : ${pending.service.name}\n` +
            `Quantity: ${pending.quantity}\n` +
            `Status  : Processing\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `Order ID : #${order.id.substring(0, 8).toUpperCase()}\n` +
            `Panel    : ${pending.service.panelDisplayName}\n` +
            `Panel Order ID: ${smmOrderId}`
        );

        logger.success(`[Bot] Order confirmed: ${order.id} → SMM #${smmOrderId}`);
        return true;

    } catch (err) {
        logger.error(`[Bot] Error processing confirmation:`, err);
        await ctx.reply(
            `🚨 System Error\n\n` +
            `Something went wrong while processing your order.\n` +
            `Please try again.`
        );
        return true;
    }
}
