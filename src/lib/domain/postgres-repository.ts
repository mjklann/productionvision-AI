/**
 * Postgres implementation of ConceptRunRepository.
 *
 * A run writes the whole normalised graph in one transaction:
 *
 *   project → venue_image → venue_analysis
 *           → event_brief  → production_concept → generation
 *           → run          → usage_events
 *
 * Reads reconstitute a `ConceptRun` and re-validate the JSONB documents with
 * the same Zod schemas the AI providers are held to, so a schema change can
 * never silently return a malformed historical row.
 */

import type { PoolClient } from 'pg';
import { getPool, ensureSchema, withTransaction } from '@/lib/db/pool';
import { newId, type ConceptRun, type Id, type UsageEvent } from '@/lib/domain/models';
import type { ConceptRunRepository } from '@/lib/domain/repository';
import { logger } from '@/lib/logging/logger';
import { eventBriefSchema } from '@/lib/schemas/event-brief';
import { productionConceptSchema } from '@/lib/schemas/production-concept';
import { venueAnalysisSchema } from '@/lib/schemas/venue-analysis';
import type { TenantScope } from '@/lib/tenancy';

export class PostgresConceptRunRepository implements ConceptRunRepository {
  readonly name = 'postgres';

  async save(run: ConceptRun, scope: TenantScope): Promise<void> {
    const accountId = scope.accountId;

    await withTransaction(async (client) => {
      await ensureAccount(client, accountId);

      const projectId = run.projectId;
      await client.query(
        `INSERT INTO projects (id, account_id, user_id, name)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [projectId, accountId, scope.userId, projectNameFor(run)],
      );

      const venueImageId = newId('vimg');
      await client.query(
        `INSERT INTO venue_images
           (id, account_id, project_id, storage_key, mime_type, byte_size, original_filename)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          venueImageId,
          accountId,
          projectId,
          run.venueImage.storageKey,
          run.venueImage.mimeType,
          0,
          run.venueImage.originalFilename,
        ],
      );

      const analysisId = newId('van');
      await client.query(
        `INSERT INTO venue_analyses
           (id, account_id, venue_image_id, provider, model, analysis, duration_ms, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          analysisId,
          accountId,
          venueImageId,
          run.analysisMeta.provider,
          run.analysisMeta.model,
          JSON.stringify(run.analysis),
          run.analysisMeta.durationMs,
          run.analysisMeta.isDemo,
        ],
      );

      const briefId = newId('brief');
      await client.query(
        `INSERT INTO event_briefs (id, account_id, project_id, brief)
         VALUES ($1, $2, $3, $4)`,
        [briefId, accountId, projectId, JSON.stringify(run.brief)],
      );

      const conceptId = newId('conc');
      await client.query(
        `INSERT INTO production_concepts
           (id, account_id, event_brief_id, venue_analysis_id, provider, model, concept,
            duration_ms, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          conceptId,
          accountId,
          briefId,
          analysisId,
          run.conceptMeta.provider,
          run.conceptMeta.model,
          JSON.stringify(run.concept),
          run.conceptMeta.durationMs,
          run.conceptMeta.isDemo,
        ],
      );

      const generationId = newId('gen');
      await client.query(
        `INSERT INTO generations
           (id, account_id, production_concept_id, venue_image_id, provider, model,
            provider_generation_id, visualization_prompt, negative_prompt, storage_key,
            mime_type, duration_ms, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          generationId,
          accountId,
          conceptId,
          venueImageId,
          run.visualization.provider,
          run.visualization.model,
          run.visualization.providerGenerationId,
          run.visualization.prompt,
          run.visualization.negativePrompt,
          run.visualization.storageKey,
          run.visualization.mimeType,
          run.visualization.durationMs,
          run.visualization.isDemo,
        ],
      );

      await client.query(
        `INSERT INTO runs
           (id, account_id, project_id, status, stage, venue_image_id, venue_analysis_id,
            event_brief_id, production_concept_id, generation_id, total_duration_ms,
            started_at, completed_at)
         VALUES ($1, $2, $3, 'succeeded', 'prepare_summary', $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           stage = EXCLUDED.stage,
           venue_image_id = EXCLUDED.venue_image_id,
           venue_analysis_id = EXCLUDED.venue_analysis_id,
           event_brief_id = EXCLUDED.event_brief_id,
           production_concept_id = EXCLUDED.production_concept_id,
           generation_id = EXCLUDED.generation_id,
           total_duration_ms = EXCLUDED.total_duration_ms,
           completed_at = EXCLUDED.completed_at`,
        [
          run.runId,
          accountId,
          projectId,
          venueImageId,
          analysisId,
          briefId,
          conceptId,
          generationId,
          run.totalDurationMs,
          new Date(new Date(run.createdAt).getTime() - run.totalDurationMs),
          run.createdAt,
        ],
      );

      for (const event of run.usage) {
        await client.query(
          `INSERT INTO usage_events
             (id, account_id, run_id, stage, provider, model, units, duration_ms, is_demo,
              estimated_cost_usd)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            event.id,
            accountId,
            run.runId,
            event.stage,
            event.provider,
            event.model,
            JSON.stringify(event.units),
            event.durationMs,
            event.isDemo,
            event.estimatedCostUsd,
          ],
        );
      }
    });

    logger.debug('run persisted', { runId: run.runId, usageEvents: run.usage.length });
  }

  async get(id: Id, scope: TenantScope): Promise<ConceptRun | null> {
    const rows = await this.query(
      `${SELECT_RUN} WHERE r.id = $1 AND r.account_id = $2 LIMIT 1`,
      [id, scope.accountId],
    );
    if (rows.length === 0) return null;
    return this.hydrate(rows[0]!, scope);
  }

  async listRecent(limit: number, scope: TenantScope): Promise<ConceptRun[]> {
    const rows = await this.query(
      `${SELECT_RUN} WHERE r.account_id = $1 AND r.status = 'succeeded'
       ORDER BY r.created_at DESC LIMIT $2`,
      [scope.accountId, limit],
    );
    return Promise.all(rows.map((row) => this.hydrate(row, scope)));
  }

  private async query(sql: string, params: unknown[]): Promise<RunRow[]> {
    const pool = getPool();
    if (!pool) throw new Error('PostgresConceptRunRepository used without a configured database');
    await ensureSchema();
    const { rows } = await pool.query<RunRow>(sql, params);
    return rows;
  }

  private async hydrate(row: RunRow, scope: TenantScope): Promise<ConceptRun> {
    const { rows: usageRows } = await (getPool()!).query<UsageRow>(
      `SELECT id, stage, provider, model, units, duration_ms, is_demo, estimated_cost_usd,
              created_at
         FROM usage_events
        WHERE account_id = $1 AND run_id = $2
        ORDER BY created_at ASC`,
      [scope.accountId, row.id],
    );

    return {
      runId: row.id,
      accountId: row.account_id,
      projectId: row.project_id,
      createdAt: row.created_at.toISOString(),
      venueImage: {
        url: `/api/files/${row.venue_storage_key}`,
        storageKey: row.venue_storage_key,
        mimeType: row.venue_mime_type,
        originalFilename: row.venue_original_filename,
      },
      // Re-validated rather than cast: historical rows must still satisfy the
      // current contract, and a mismatch should surface here, loudly.
      analysis: venueAnalysisSchema.parse(row.analysis),
      analysisMeta: {
        provider: row.analysis_provider,
        model: row.analysis_model,
        durationMs: row.analysis_duration_ms,
        isDemo: row.analysis_is_demo,
      },
      brief: eventBriefSchema.parse(row.brief),
      concept: productionConceptSchema.parse(row.concept),
      conceptMeta: {
        provider: row.concept_provider,
        model: row.concept_model,
        durationMs: row.concept_duration_ms,
        isDemo: row.concept_is_demo,
      },
      visualization: {
        url: `/api/files/${row.generation_storage_key}`,
        storageKey: row.generation_storage_key,
        mimeType: row.generation_mime_type,
        prompt: row.visualization_prompt,
        negativePrompt: row.negative_prompt,
        provider: row.generation_provider,
        model: row.generation_model,
        providerGenerationId: row.provider_generation_id,
        durationMs: row.generation_duration_ms,
        isDemo: row.generation_is_demo,
      },
      totalDurationMs: row.total_duration_ms ?? 0,
      usage: usageRows.map(
        (usage): UsageEvent => ({
          id: usage.id,
          accountId: row.account_id,
          runId: row.id,
          stage: usage.stage,
          provider: usage.provider,
          model: usage.model,
          units: usage.units,
          durationMs: usage.duration_ms,
          isDemo: usage.is_demo,
          estimatedCostUsd:
            usage.estimated_cost_usd === null ? null : Number(usage.estimated_cost_usd),
          createdAt: usage.created_at.toISOString(),
        }),
      ),
    };
  }
}

/** Idempotent so the bootstrap account exists even on a database seeded elsewhere. */
async function ensureAccount(client: PoolClient, accountId: string): Promise<void> {
  await client.query(
    `INSERT INTO accounts (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
    [accountId, 'Default Account'],
  );
}

function projectNameFor(run: ConceptRun): string {
  return run.venueImage.originalFilename?.replace(/\.[a-z0-9]+$/i, '') || 'Untitled project';
}

const SELECT_RUN = `
  SELECT r.id, r.account_id, r.project_id, r.created_at, r.total_duration_ms,
         vi.storage_key       AS venue_storage_key,
         vi.mime_type         AS venue_mime_type,
         vi.original_filename AS venue_original_filename,
         va.analysis, va.provider AS analysis_provider, va.model AS analysis_model,
         va.duration_ms AS analysis_duration_ms, va.is_demo AS analysis_is_demo,
         eb.brief,
         pc.concept, pc.provider AS concept_provider, pc.model AS concept_model,
         pc.duration_ms AS concept_duration_ms, pc.is_demo AS concept_is_demo,
         g.storage_key AS generation_storage_key, g.mime_type AS generation_mime_type,
         g.visualization_prompt, g.negative_prompt,
         g.provider AS generation_provider, g.model AS generation_model,
         g.provider_generation_id, g.duration_ms AS generation_duration_ms,
         g.is_demo AS generation_is_demo
    FROM runs r
    JOIN venue_images        vi ON vi.account_id = r.account_id AND vi.id = r.venue_image_id
    JOIN venue_analyses      va ON va.account_id = r.account_id AND va.id = r.venue_analysis_id
    JOIN event_briefs        eb ON eb.account_id = r.account_id AND eb.id = r.event_brief_id
    JOIN production_concepts pc ON pc.account_id = r.account_id AND pc.id = r.production_concept_id
    JOIN generations          g ON g.account_id = r.account_id AND g.id = r.generation_id
`;

interface RunRow {
  id: string;
  account_id: string;
  project_id: string;
  created_at: Date;
  total_duration_ms: number | null;
  venue_storage_key: string;
  venue_mime_type: string;
  venue_original_filename: string | null;
  analysis: unknown;
  analysis_provider: string;
  analysis_model: string;
  analysis_duration_ms: number;
  analysis_is_demo: boolean;
  brief: unknown;
  concept: unknown;
  concept_provider: string;
  concept_model: string;
  concept_duration_ms: number;
  concept_is_demo: boolean;
  generation_storage_key: string;
  generation_mime_type: string;
  visualization_prompt: string;
  negative_prompt: string | null;
  generation_provider: string;
  generation_model: string;
  provider_generation_id: string | null;
  generation_duration_ms: number;
  generation_is_demo: boolean;
}

interface UsageRow {
  id: string;
  stage: string;
  provider: string;
  model: string;
  units: UsageEvent['units'];
  duration_ms: number;
  is_demo: boolean;
  estimated_cost_usd: string | null;
  created_at: Date;
}
