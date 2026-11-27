import 'dotenv/config';
import bcrypt from 'bcrypt';
import { db, pool } from '@/db';
import { librarians, members } from '@/db/schema';
import logger from '@/utils/core/logger';

const seedLibrarian = async (): Promise<void> => {
  logger.info('[Seed] Checking if librarian account already exists...');
  const existingLibrarians = await db.select().from(librarians).limit(1);

  if (existingLibrarians.length > 0) {
    logger.info('[Seed] A librarian account already exists. Skipping librarian seed.');
    return;
  }

  const nip = process.env.SEED_LIBRARIAN_NIP || '198001012005011001';
  const password = process.env.SEED_LIBRARIAN_PASSWORD || 'admin123';
  const nama = process.env.SEED_LIBRARIAN_NAMA || 'Administrator Perpustakaan';
  const email = process.env.SEED_LIBRARIAN_EMAIL || 'admin@sitako.local';
  const telepon = process.env.SEED_LIBRARIAN_TELEPON || '081234567890';
  const foto = process.env.SEED_LIBRARIAN_FOTO || 'default.png';

  const hashedPassword = await bcrypt.hash(password, 10);

  await db.insert(librarians).values({
    nama,
    nip,
    email,
    password: hashedPassword,
    telepon,
    foto,
    status_aktif: true,
  });

  logger.info(
    `[Seed] Initial librarian created successfully!\n  NIP     : ${nip}\n  Password: ${password}\n  Nama    : ${nama}\n  Email   : ${email}`,
  );
};

const seedMember = async (): Promise<void> => {
  logger.info('[Seed] Checking if student (member) account already exists...');
  const existingMembers = await db.select().from(members).limit(1);

  if (existingMembers.length > 0) {
    logger.info('[Seed] A student (member) account already exists. Skipping member seed.');
    return;
  }

  const nis = process.env.SEED_MEMBER_NIS || '20240001';
  const password = process.env.SEED_MEMBER_PASSWORD || 'siswa123';
  const nama = process.env.SEED_MEMBER_NAMA || 'Siswa Perpustakaan';
  const email = process.env.SEED_MEMBER_EMAIL || 'siswa@sitako.local';
  const telepon = process.env.SEED_MEMBER_TELEPON || '081234567891';
  const foto = process.env.SEED_MEMBER_FOTO || 'default.png';

  const hashedPassword = await bcrypt.hash(password, 10);

  await db.insert(members).values({
    nama,
    nis,
    email,
    password: hashedPassword,
    telepon,
    foto,
    status_aktif: true,
  });

  logger.info(
    `[Seed] Initial student (member) created successfully!\n  NIS     : ${nis}\n  Password: ${password}\n  Nama    : ${nama}\n  Email   : ${email}`,
  );
};

export const runSeed = async (): Promise<void> => {
  try {
    await seedLibrarian();
    await seedMember();
  } catch (error) {
    logger.error('[Seed] Failed to seed accounts:', error);
    throw error;
  }
};

if (require.main === module || process.argv[1]?.includes('seed')) {
  runSeed()
    .then(async () => {
      await pool.end();
      logger.info('[Seed] Database connection closed.');
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('[Seed] Seeder script exited with error:', err);
      await pool.end();
      process.exit(1);
    });
}
