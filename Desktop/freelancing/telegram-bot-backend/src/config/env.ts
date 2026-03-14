import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
    PORT: z.string().default('4000'),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

    // Database
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    // Telegram — Main success bot
    TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN is required'),
    TELEGRAM_ADMIN_CHAT_ID: z.string().min(1, 'TELEGRAM_ADMIN_CHAT_ID is required'),

    // Telegram — Failed orders bot (reply "y" to approve)
    TELEGRAM_FAILED_BOT_TOKEN: z.string().min(1, 'TELEGRAM_FAILED_BOT_TOKEN is required'),
    TELEGRAM_FAILED_CHAT_ID: z.string().min(1, 'TELEGRAM_FAILED_CHAT_ID is required'),

    // Supportive SMM Panel (Reel Views: 602, Likes: 554)
    SUPPORTIVE_SMM_API_URL: z.string().default('https://supportivesmm.com/api/v2'),
    SUPPORTIVE_SMM_API_KEY: z.string().min(1, 'SUPPORTIVE_SMM_API_KEY is required'),

    // Indian Supportive SMM Panel (Followers: 12560)
    IND_SMM_API_URL: z.string().default('https://indianprovider.com/api/v2'),
    IND_SMM_API_KEY: z.string().min(1, 'IND_SMM_API_KEY is required'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    console.error('❌ Invalid environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
