import { smmService } from '../../services/smm.service';
import { logger } from '../../utils/logger';

/**
 * Fetch and format balances from all connected SMM panels.
 * Returns a formatted string for Telegram.
 */
export async function getFormattedBalances(): Promise<string> {
    try {
        const [supportive, ind] = await Promise.all([
            smmService.getBalance('SUPPORTIVE_SMM').catch(err => ({ balance: 'Error', currency: '', error: err.message })),
            smmService.getBalance('IND_SMM').catch(err => ({ balance: 'Error', currency: '', error: err.message })),
        ]);

        const formatLine = (label: string, res: any) => {
            if (res.error) {
                return `❌ ${label} : <code>${res.error}</code>`;
            }
            return `✅ ${label} : <b>₹${res.balance}</b>`;
        };

        return (
            `💰 <b>PANEL BALANCE STATUS</b>\n\n` +
            `${formatLine('Supportive SMM', supportive)}\n` +
            `${formatLine('Indian Supportive SMM', ind)}\n\n` +
            `<i>Connected Panels: 2</i>`
        );
    } catch (error) {
        logger.error('[BalanceHandler] Unexpected error fetching balances:', error);
        return '❌ Failed to fetch balance status.';
    }
}
