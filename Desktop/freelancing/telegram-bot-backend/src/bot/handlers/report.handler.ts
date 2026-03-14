import { Context } from 'telegraf';
import { prisma } from '../../../lib/initiatePrisma';
import { logger } from '../../utils/logger';

/**
 * Handle 'today' and 'yesterday' collection report commands.
 */
export async function handleReportCommand(ctx: Context): Promise<boolean> {
    const text = (ctx.message && 'text' in ctx.message) ? ctx.message.text?.trim().toLowerCase() : '';
    if (!text) return false;

    if (text !== 'today' && text !== 'yesterday') return false;

    try {
        // Calculate date range in IST
        const now = new Date();
        const istOffset = 5.5 * 60 * 60 * 1000;
        const istNow = new Date(now.getTime() + istOffset);

        let startDate: Date;
        let endDate: Date;
        let dateLabel: string;

        if (text === 'today') {
            // Start of today IST
            const istMidnight = new Date(istNow);
            istMidnight.setUTCHours(0, 0, 0, 0);
            startDate = new Date(istMidnight.getTime() - istOffset); // Convert back to UTC
            endDate = now; // Current time
            dateLabel = istNow.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                timeZone: 'Asia/Kolkata',
            });
        } else {
            // Yesterday IST
            const istYesterday = new Date(istNow);
            istYesterday.setUTCDate(istYesterday.getUTCDate() - 1);
            const istYesterdayMidnight = new Date(istYesterday);
            istYesterdayMidnight.setUTCHours(0, 0, 0, 0);
            startDate = new Date(istYesterdayMidnight.getTime() - istOffset);

            const istTodayMidnight = new Date(istNow);
            istTodayMidnight.setUTCHours(0, 0, 0, 0);
            endDate = new Date(istTodayMidnight.getTime() - istOffset);

            dateLabel = istYesterday.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                timeZone: 'Asia/Kolkata',
            });
        }

        // Query orders within date range that have successful payments
        const ordersWithPayments = await prisma.order.findMany({
            where: {
                createdAt: {
                    gte: startDate,
                    lt: endDate,
                },
                payment: {
                    status: 'SUCCESS',
                },
            },
            include: {
                payment: true,
                smmOrder: true,
            },
        });

        // Query bot orders (amount = 0, no payment)
        const botOrders = await prisma.order.findMany({
            where: {
                createdAt: {
                    gte: startDate,
                    lt: endDate,
                },
                payment: null,
                status: {
                    in: ['PROCESSING', 'COMPLETED'],
                },
            },
            include: {
                smmOrder: true,
            },
        });

        // Calculate collection from website orders
        const websiteCollection = ordersWithPayments.reduce((sum, o) => sum + (o.payment?.amount ?? 0), 0);

        // Calculate total spend from all SMM orders (website + bot)
        const allOrders = [...ordersWithPayments, ...botOrders];
        const totalSpend = allOrders.reduce((sum, o) => sum + (o.smmOrder?.charge ?? 0), 0);

        const netProfit = websiteCollection - totalSpend;
        const totalOrders = allOrders.length;

        const title = text === 'today' ? 'TODAY' : 'YESTERDAY';

        const report =
            `📊 ${title} COLLECTION REPORT\n` +
            `📅 Date: ${dateLabel}\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `💵 COLLECTION SUMMARY\n\n` +
            `Website Orders : ${ordersWithPayments.length}\n` +
            `Website Revenue: ₹${websiteCollection.toFixed(2)}\n\n` +
            `Bot Orders     : ${botOrders.length}\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `📦 TOTAL ORDERS : ${totalOrders}\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `💸 TOTAL SPEND  : ₹${totalSpend.toFixed(2)}\n\n` +
            `━━━━━━━━━━━━━━\n` +
            `${netProfit >= 0 ? '🟢' : '🔴'} NET PROFIT  : ₹${netProfit.toFixed(2)}`;

        await ctx.reply(report);
        logger.info(`[Bot] Sent ${text} report: ${totalOrders} orders, collection ₹${websiteCollection}, spend ₹${totalSpend}`);
        return true;

    } catch (err) {
        logger.error(`[Bot] Error generating ${text} report:`, err);
        await ctx.reply(`🚨 Error generating ${text} report.\nPlease try again.`);
        return true;
    }
}
