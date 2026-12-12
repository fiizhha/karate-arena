import { closeDb, ensureSchema, getDb } from './index';
import { seedAll } from './seed';

/**
 * One-time database bootstrap for a fresh Supabase/PostgreSQL database.
 *
 *   DATABASE_URL=... DATABASE_SSL=true SEED_DEMO=false npm run db:setup
 *
 * Creates the schema and the admin account. Demo data is only inserted when
 * SEED_DEMO is left at its default (true).
 */
const handle = await getDb();
try {
  await ensureSchema(handle);
  console.log('[db:setup] schema siap');
  await seedAll();
  console.log('[db:setup] akun admin siap');
} finally {
  await closeDb();
}
