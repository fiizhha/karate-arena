import dotenv from 'dotenv';
import path from 'node:path';

const cwd = process.cwd();
// Load the monorepo root .env first, then an app-local .env (if any).
dotenv.config({ path: path.resolve(cwd, '../../.env') });
dotenv.config({ path: path.resolve(cwd, '.env'), override: true });

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(value.toLowerCase());
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: (process.env.NODE_ENV ?? 'development') === 'production',
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  webOrigin: (process.env.WEB_ORIGIN ?? 'http://localhost:5173').replace(/\/$/, ''),
  databaseUrl: process.env.DATABASE_URL?.trim() || null,
  pgliteDir: path.resolve(cwd, process.env.PGLITE_DIR ?? './data/pglite'),
  dataDir: path.resolve(cwd, './data'),
  uploadsDir: path.resolve(cwd, './data/uploads'),
  jwtSecret: process.env.JWT_SECRET ?? 'tatami-arena-dev-secret',
  adminEmail: (process.env.ADMIN_EMAIL ?? 'admin@tatami.local').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD ?? 'admin123',
  adminName: process.env.ADMIN_NAME ?? 'Administrator',
  seedDemo: bool(process.env.SEED_DEMO, true),
  databaseSsl: bool(process.env.DATABASE_SSL, false),
  databasePoolMax: Number(process.env.DATABASE_POOL_MAX ?? (process.env.VERCEL ? 3 : 10)),
  googleApiKey: process.env.GOOGLE_API_KEY?.trim() || null,
  // Serverless hosts (Vercel) cannot keep Socket.IO connections or run the
  // bootstrap migration/seed on every cold start.
  enableSocketIo: bool(process.env.ENABLE_SOCKET_IO, !process.env.VERCEL),
  autoMigrate: bool(process.env.AUTO_MIGRATE, !process.env.VERCEL),
  autoSeed: bool(process.env.AUTO_SEED, !process.env.VERCEL),
  isServerless: Boolean(process.env.VERCEL),
};

export const isDev = !env.isProduction;
