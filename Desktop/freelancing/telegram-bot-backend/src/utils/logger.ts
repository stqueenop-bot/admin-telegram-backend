/**
 * Simple colorized logger for the Telegram bot backend.
 */
const colors = {
    reset: '\x1b[0m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
    gray: '\x1b[90m',
};

function timestamp(): string {
    return new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

export const logger = {
    info: (msg: string, ...args: unknown[]) => {
        console.log(`${colors.blue}[INFO]${colors.reset} ${colors.gray}${timestamp()}${colors.reset} ${msg}`, ...args);
    },
    success: (msg: string, ...args: unknown[]) => {
        console.log(`${colors.green}[OK]${colors.reset} ${colors.gray}${timestamp()}${colors.reset} ${msg}`, ...args);
    },
    warn: (msg: string, ...args: unknown[]) => {
        console.warn(`${colors.yellow}[WARN]${colors.reset} ${colors.gray}${timestamp()}${colors.reset} ${msg}`, ...args);
    },
    error: (msg: string, ...args: unknown[]) => {
        console.error(`${colors.red}[ERROR]${colors.reset} ${colors.gray}${timestamp()}${colors.reset} ${msg}`, ...args);
    },
    debug: (msg: string, ...args: unknown[]) => {
        if (process.env.NODE_ENV !== 'production') {
            console.log(`${colors.cyan}[DEBUG]${colors.reset} ${colors.gray}${timestamp()}${colors.reset} ${msg}`, ...args);
        }
    },
};
