import { PrismaClient } from '../generated/prisma/index.js';

const prisma = new PrismaClient();

async function main() {
    console.log('🌱 Seeding database...');

    // Seed admin email
    const adminEmail = await prisma.adminEmail.upsert({
        where: { email: 'admin@socialboost.com' },
        update: {},
        create: {
            email: 'admin@socialboost.com',
        },
    });

    console.log(`✅ Admin email seeded: ${adminEmail.email}`);
    console.log('🌱 Seeding complete!');
}

main()
    .catch((e) => {
        console.error('❌ Seeding failed:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
