import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { env } from '../env';
import { DDL } from './ddl';
import * as schema from './schema';

// PGlite and node-postgres expose the same Drizzle API surface. We type the
// shared handle against PgDatabase so route code is driver-agnostic.
export type Db = PgDatabase<any, typeof schema>;

let db: Db | null = null;
let close: (() => Promise<void>) | null = null;

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * PGlite is a single-process embedded database. Opening the same data directory
 * from two API processes corrupts it (WASM `RuntimeError: Aborted()`), so take
 * a PID lock before starting the engine and fail with a clear message instead.
 */
function acquirePgliteLock(dir: string): () => void {
  // Keep the lock beside the data directory: initdb refuses a non-empty dir.
  const lockPath = `${dir}.lock`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(lockPath, 'wx');
      try {
        writeSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
      } finally {
        closeSync(fd);
      }
      return () => {
        try {
          unlinkSync(lockPath);
        } catch {
          // Already removed.
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;

      let owner = 0;
      try {
        owner = Number(JSON.parse(readFileSync(lockPath, 'utf8')).pid);
      } catch {
        owner = 0;
      }

      if (owner && owner !== process.pid && isProcessAlive(owner)) {
        throw new Error(
          `Database PGlite sedang dipakai oleh proses API lain (PID ${owner}). ` +
            'Hentikan API yang sedang berjalan sebelum menjalankan yang baru — ' +
            'PGlite hanya bisa dibuka oleh satu proses pada satu waktu.',
        );
      }

      try {
        unlinkSync(lockPath);
      } catch {
        // Another process cleaned it up first; retry below.
      }
    }
  }

  throw new Error(`Tidak bisa mengunci database PGlite di ${dir}.`);
}

export async function getDb(): Promise<Db> {
  if (db) return db;

  if (env.databaseUrl) {
    const pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
      max: env.databasePoolMax,
      idleTimeoutMillis: env.isServerless ? 10_000 : 30_000,
      connectionTimeoutMillis: 10_000,
    });
    db = drizzleNodePg(pool, { schema }) as unknown as Db;
    close = async () => {
      await pool.end();
    };
  } else {
    mkdirSync(env.pgliteDir, { recursive: true });
    const releaseLock = acquirePgliteLock(env.pgliteDir);
    const client = new PGlite(env.pgliteDir);
    try {
      await client.waitReady;
    } catch (error) {
      releaseLock();
      throw error;
    }
    db = drizzlePglite(client, { schema }) as unknown as Db;
    close = async () => {
      await client.close();
      releaseLock();
    };
  }

  return db;
}

/**
 * Test helper: point the shared `getDb()` handle at an isolated database (for
 * example an in-memory PGlite) so route tests never touch the dev data folder.
 */
export function useDbForTests(handle: Db, closeFn?: () => Promise<void>): void {
  db = handle;
  close = closeFn ?? null;
}

export async function ensureSchema(handle?: Db): Promise<void> {
  const database = handle ?? (await getDb());
  for (const statement of DDL) {
    await database.execute(sql.raw(statement));
  }
}

export async function closeDb(): Promise<void> {
  if (close) {
    await close();
    close = null;
    db = null;
  }
}
