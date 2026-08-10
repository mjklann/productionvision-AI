/**
 * Postgres connection pool.
 *
 * Lazy and cached on globalThis so Next.js dev-server module reloads don't leak
 * pools. Returns null when DATABASE_URL is absent, which is how the app keeps
 * working locally (and in tests) with the in-memory repository.
 */

import { Pool, type PoolClient } from 'pg';
import { getConfig } from '@/lib/config';
import { logger } from '@/lib/logging/logger';
import { runMigrations } from '@/lib/db/migrate';

const globalStore = globalThis as typeof globalThis & {
  __pvPool?: Pool | null;
  __pvMigrations?: Promise<void>;
};

/**
 * Railway's private network (`*.railway.internal`) is not TLS-terminated, so
 * SSL is only enabled for connections that leave it.
 */
function sslConfig(connectionString: string): false | { rejectUnauthorized: boolean } {
  if (process.env.DATABASE_SSL === 'disable') return false;
  if (process.env.DATABASE_SSL === 'require') return { rejectUnauthorized: false };
  if (connectionString.includes('.railway.internal')) return false;
  if (/@(localhost|127\.0\.0\.1)[:/]/.test(connectionString)) return false;
  // Managed providers front Postgres with certs this client has no CA for.
  return { rejectUnauthorized: false };
}

export function getPool(): Pool | null {
  if (globalStore.__pvPool !== undefined) return globalStore.__pvPool;

  const { database } = getConfig();
  if (!database.url) {
    globalStore.__pvPool = null;
    return null;
  }

  const pool = new Pool({
    connectionString: database.url,
    ssl: sslConfig(database.url),
    max: database.poolSize,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'productionvision-ai',
  });

  // A pool-level error would otherwise crash the process on a dropped backend.
  pool.on('error', (err) => {
    logger.error('postgres pool error', { error: err.message });
  });

  globalStore.__pvPool = pool;
  return pool;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getConfig().database.url);
}

/**
 * Ensure the schema is present before the first query.
 *
 * Runs once per process. Set MIGRATE_ON_BOOT=false to disable — do that when
 * you move migrations to a Railway pre-deploy command.
 */
export function ensureSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return Promise.resolve();

  if (!getConfig().database.migrateOnBoot) return Promise.resolve();

  globalStore.__pvMigrations ??= runMigrations(pool).catch((err) => {
    // Reset so a later request can retry rather than being stuck on a
    // permanently rejected promise.
    globalStore.__pvMigrations = undefined;
    throw err;
  });

  return globalStore.__pvMigrations;
}

/** Run a function inside a transaction, rolling back on any throw. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  if (!pool) throw new Error('withTransaction called without a configured database');

  await ensureSchema();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The connection is already broken; the pool will discard it.
    }
    throw err;
  } finally {
    client.release();
  }
}
