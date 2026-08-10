/**
 * GET /api/health — Railway health check.
 *
 * Reports which backing services are configured and whether Postgres actually
 * answers. Returns 503 when a configured database is unreachable so Railway
 * does not route traffic to an instance that cannot persist anything.
 *
 * Deliberately exposes no secrets: provider names and models only, never keys,
 * connection strings or hostnames.
 */

import { getConfig } from '@/lib/config';
import { getPool, isDatabaseConfigured } from '@/lib/db/pool';
import { logger } from '@/lib/logging/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const config = getConfig();
  let database: 'not_configured' | 'ok' | 'unreachable' = 'not_configured';

  if (isDatabaseConfigured()) {
    try {
      await getPool()!.query('SELECT 1');
      database = 'ok';
    } catch (err) {
      database = 'unreachable';
      logger.error('health check: database unreachable', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const healthy = database !== 'unreachable';

  return Response.json(
    {
      status: healthy ? 'ok' : 'degraded',
      database,
      storage: config.storage.provider,
      providers: {
        vision: `${config.vision.provider}/${config.vision.model}`,
        llm: `${config.llm.provider}/${config.llm.model}`,
        image: `${config.image.provider}/${config.image.model}`,
      },
      demoMode:
        config.vision.provider === 'mock' ||
        config.llm.provider === 'mock' ||
        config.image.provider === 'mock',
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
