import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { SmmPanelName } from '../bot/constants';

/**
 * Response from SMM panel when placing an order.
 */
interface SmmAddOrderResponse {
    order?: number;
    error?: string;
}

/**
 * Response from SMM panel when checking order status.
 */
export interface SmmOrderStatusResponse {
    charge?: string;
    start_count?: string;
    status?: string;
    remains?: string;
    currency?: string;
    error?: string;
}

/**
 * SMM service entry from the panel.
 */
export interface SmmServiceEntry {
    service: number;
    name: string;
    type: string;
    category: string;
    rate: string;
    min: string;
    max: string;
    description?: string;
    dripfeed: boolean;
    refill: boolean;
    cancel: boolean;
}

/**
 * Balance response from SMM panel.
 */
interface SmmBalanceResponse {
    balance?: string;
    currency?: string;
    error?: string;
}

/**
 * Panel configuration (URL + API key).
 */
interface PanelConfig {
    apiUrl: string;
    apiKey: string;
}

/**
 * Multi-panel SMM service.
 * Routes orders to the correct panel (Supportive SMM or IND SMM)
 * based on the panel name from the service config.
 */
class SmmService {
    private panels: Record<SmmPanelName, PanelConfig>;

    constructor() {
        this.panels = {
            SUPPORTIVE_SMM: {
                apiUrl: env.SUPPORTIVE_SMM_API_URL,
                apiKey: env.SUPPORTIVE_SMM_API_KEY,
            },
            IND_SMM: {
                apiUrl: env.IND_SMM_API_URL,
                apiKey: env.IND_SMM_API_KEY,
            },
        };
    }

    /**
     * Generic POST to an SMM panel API.
     */
    private async post<T>(panel: SmmPanelName, params: Record<string, string | number>): Promise<T> {
        const config = this.panels[panel];

        const payload = new URLSearchParams({
            key: config.apiKey,
            ...Object.entries(params).reduce(
                (acc, [k, v]) => ({ ...acc, [k]: String(v) }),
                {} as Record<string, string>
            ),
        });

        const response = await axios.post<T>(config.apiUrl, payload.toString(), {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            timeout: 20000,
        });

        return response.data;
    }

    /**
     * Fetch all available services from the specified panel.
     */
    async getServices(panel: SmmPanelName): Promise<SmmServiceEntry[]> {
        logger.info(`[SMM:${panel}] Fetching service list...`);
        const services = await this.post<SmmServiceEntry[]>(panel, { action: 'services' });
        logger.info(`[SMM:${panel}] Fetched ${services.length} services`);
        return services;
    }

    /**
     * Get the current account balance on the specified panel.
     */
    async getBalance(panel: SmmPanelName): Promise<{ balance: string; currency: string }> {
        logger.info(`[SMM:${panel}] Fetching balance...`);
        const response = await this.post<SmmBalanceResponse>(panel, { action: 'balance' });

        if (response.error) {
            throw new Error(response.error);
        }

        return {
            balance: response.balance ?? '0',
            currency: response.currency ?? 'USD',
        };
    }

    /**
     * Place an order on the specified SMM panel.
     * @returns the SMM panel order ID
     */
    async placeOrder(params: {
        panel: SmmPanelName;
        serviceId: number;
        link: string;
        quantity: number;
    }): Promise<{ orderId: number }> {
        const { panel, serviceId, link, quantity } = params;

        logger.info(`[SMM:${panel}] Placing order: service=${serviceId}, link=${link}, qty=${quantity}`);

        const response = await this.post<SmmAddOrderResponse>(panel, {
            action: 'add',
            service: serviceId,
            link,
            quantity,
        });

        if (response.error) {
            logger.error(`[SMM:${panel}] Order failed: ${response.error}`);
            throw new Error(response.error);
        }

        if (!response.order) {
            throw new Error('SMM panel returned no order ID');
        }

        logger.success(`[SMM:${panel}] Order placed. Panel Order ID: ${response.order}`);
        return { orderId: response.order };
    }

    /**
     * Check the status of an existing order on the specified panel.
     */
    async getOrderStatus(panel: SmmPanelName, smmOrderId: string | number): Promise<SmmOrderStatusResponse> {
        logger.info(`[SMM:${panel}] Checking status: ${smmOrderId}`);

        const response = await this.post<SmmOrderStatusResponse>(panel, {
            action: 'status',
            order: smmOrderId,
        });

        if (response.error) {
            throw new Error(response.error);
        }

        return response;
    }
}

export const smmService = new SmmService();

