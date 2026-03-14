/**
 * Service configuration for the Telegram bot.
 * Maps Instagram link types to the correct SMM panel, service ID, and allowed quantities.
 */

export type SmmPanelName = 'SUPPORTIVE_SMM' | 'IND_SMM';

export interface ServiceConfig {
    name: string;
    serviceId: number;
    panel: SmmPanelName;
    panelDisplayName: string;
    allowedQuantities: number[];
    linkTypes: string[]; // which Instagram link types this service handles
}

/**
 * All available services the bot can process.
 * The bot auto-detects the service from the link type.
 *
 * ROUTING:
 *   - Reel Views  → Service 602  → Supportive SMM
 *   - Followers   → Service 12560 → Indian Supportive SMM
 *   - Likes       → Service 554  → Supportive SMM
 */
export const SERVICES: ServiceConfig[] = [
    {
        name: 'Reel Views',
        serviceId: 602,
        panel: 'SUPPORTIVE_SMM',
        panelDisplayName: 'Supportive SMM',
        allowedQuantities: [5000, 10000, 25000],
        linkTypes: ['reel'],
    },
    {
        name: 'Followers',
        serviceId: 3822,
        panel: 'IND_SMM',
        panelDisplayName: 'Indian Supportive SMM',
        allowedQuantities: [50, 100, 200],
        linkTypes: ['profile'],
    },
    {
        name: 'Likes',
        serviceId: 3924,
        panel: 'IND_SMM',
        panelDisplayName: 'Indian Supportive SMM',
        allowedQuantities: [1000],
        linkTypes: ['post', 'reel'],
    },
    {
        name: 'Comments',
        serviceId: 670,
        panel: 'SUPPORTIVE_SMM',
        panelDisplayName: 'Supportive SMM',
        allowedQuantities: [100],
        linkTypes: ['post', 'reel'],
    },
];

/**
 * Find the matching service for a given link type and quantity.
 * For 'reel' links: Reel Views is preferred (checked first), Likes is fallback.
 */
export function findServiceForOrder(
    linkType: string,
    quantity: number
): ServiceConfig | null {
    // Find all services matching the link type
    const matching = SERVICES.filter((s) => s.linkTypes.includes(linkType));

    if (matching.length === 0) return null;

    // Try to find a service that also accepts this quantity
    for (const service of matching) {
        if (service.allowedQuantities.includes(quantity)) {
            return service;
        }
    }

    return null;
}

/**
 * Get all services matching a link type (for help messages).
 */
export function getServicesForLinkType(linkType: string): ServiceConfig[] {
    return SERVICES.filter((s) => s.linkTypes.includes(linkType));
}

/**
 * Format allowed quantities for display.
 */
export function formatAllowedQuantities(services: ServiceConfig[]): string {
    return services
        .map((s) => `${s.name}: ${s.allowedQuantities.join(', ')}`)
        .join('\n');
}
