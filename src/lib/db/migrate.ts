/**
 * Migration runner.
 *
 * Plain numbered .sql files applied in order, tracked in schema_migrations.
 * A Postgres advisory lock serialises concurrent runners, so two Railway
 * instances booting at once cannot both apply the same migration.
 *
 * No ORM: the schema is the source of truth and stays readable in SQL. Every
 * data access already goes through a repository interface, so swapping in
 * Drizzle or Prisma later is contained.
 */

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { logger } from '@/lib/logging/logger';

/** Arbitrary but stable — must be the same in every process. */
const ADVISORY_LOCK_KEY = 776_142_001;

function migrationsDir(): string {
  return path.resolve(process.cwd(), 'migrations');
}

export async function runMigrations(pool: Pool): Promise<void> {
  const dir = migrationsDir();

  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  } catch (err) {
    throw new Error(
      `Could not read migrations from ${dir}. The directory must be present next to the app at runtime ` +
        `(the Dockerfile copies it into the image). Original error: ${
          err instanceof Error ? err.message : String(err)
        }`,
    );
  }

  if (files.length === 0) {
    logger.warn('no migrations found', { dir });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name        TEXT PRIMARY KEY,
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // Blocks until any other booting instance has finished.
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);

    try {
      const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
      const applied = new Set(rows.map((row) => row.name));

      for (const file of files) {
        if (applied.has(file)) continue;

        const sql = await readFile(path.join(dir, file), 'utf8');
        const startedAt = Date.now();

        // Each migration is atomic: a failure leaves no partial schema and no
        // bookkeeping row.
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw new Error(
            `Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }

        logger.info('migration applied', { migration: file, durationMs: Date.now() - startedAt });
      }
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}
