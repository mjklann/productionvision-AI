/**
 * Pipeline behaviour: upload validation, stage ordering, and — the one that
 * matters most in production — what happens when a model returns garbage.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { extractJson, parseModelJson } from '@/lib/json';
import { AppError } from '@/lib/errors';
import { MockImageProvider } from '@/lib/ai/image-generation/mock';
import { isUsageEmpty, sumUsage } from '@/lib/ai/usage';
import { InMemoryConceptRunRepository } from '@/lib/domain/repository';
import { BOOTSTRAP_ACCOUNT_ID } from '@/lib/tenancy';
import { runConceptPipeline, validateUpload } from '@/lib/production-design/pipeline';
import { PIPELINE_STAGES, decodeSseChunk, encodeSseEvent, type PipelineEvent } from '@/lib/production-design/stages';
import { EVENT_CASES, TINY_PNG } from './fixtures';

describe('upload validation', () => {
  it('rejects an empty file', () => {
    expect(() => validateUpload({ data: new Uint8Array(0), mimeType: 'image/png' })).toThrow(AppError);
  });

  it('rejects an unsupported format', () => {
    try {
      validateUpload({ data: TINY_PNG, mimeType: 'image/gif' });
      throw new Error('expected a rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('INVALID_IMAGE_FORMAT');
      expect((err as AppError).recovery.length).toBeGreaterThan(0);
    }
  });

  it('rejects an oversized file', () => {
    const oversized = new Uint8Array(13 * 1024 * 1024);
    try {
      validateUpload({ data: oversized, mimeType: 'image/jpeg' });
      throw new Error('expected a rejection');
    } catch (err) {
      expect((err as AppError).code).toBe('IMAGE_TOO_LARGE');
    }
  });

  it('accepts a supported image', () => {
    expect(() => validateUpload({ data: TINY_PNG, mimeType: 'image/png' })).not.toThrow();
  });
});

describe('malformed AI responses', () => {
  const schema = z.object({ venueType: z.string(), features: z.array(z.string()) });

  it('recovers JSON wrapped in a code fence', () => {
    const raw = '```json\n{"venueType":"Ballroom","features":["wall"]}\n```';
    expect(extractJson(raw)).toEqual({ venueType: 'Ballroom', features: ['wall'] });
  });

  it('recovers JSON surrounded by prose', () => {
    const raw = 'Here is the analysis you asked for:\n{"venueType":"Theatre","features":[]}\nHope that helps!';
    expect(extractJson(raw)).toEqual({ venueType: 'Theatre', features: [] });
  });

  it('recovers JSON with trailing commas', () => {
    const raw = '{"venueType":"Warehouse","features":["wall",],}';
    expect(extractJson(raw)).toEqual({ venueType: 'Warehouse', features: ['wall'] });
  });

  it('does not mistake braces inside strings for structure', () => {
    const raw = '{"venueType":"Room with a } brace","features":[]}';
    expect(extractJson(raw)).toEqual({ venueType: 'Room with a } brace', features: [] });
  });

  it('throws on unparseable output', () => {
    expect(() => extractJson('I am afraid I cannot help with that.')).toThrow();
  });

  it('repairs a schema-invalid response through the repair pass', async () => {
    let repairCalls = 0;

    const { value, repaired } = await parseModelJson(
      '{"venueType":"Ballroom"}', // missing `features`
      schema,
      { stage: 'test', provider: 'mock', model: 'mock' },
      async (_raw, problem) => {
        repairCalls += 1;
        expect(problem).toContain('features');
        return '{"venueType":"Ballroom","features":["wall"]}';
      },
    );

    expect(repairCalls).toBe(1);
    expect(repaired).toBe(true);
    expect(value.features).toEqual(['wall']);
  });

  it('raises a typed, user-safe error when repair also fails', async () => {
    await expect(
      parseModelJson('not json at all', schema, {
        stage: 'test',
        provider: 'mock',
        model: 'mock-1',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AI_RESPONSE', retryable: true });

    try {
      await parseModelJson('not json at all', schema, {
        stage: 'test',
        provider: 'mock',
        model: 'mock-1',
      });
    } catch (err) {
      const client = (err as AppError).toClient();
      // The client projection must never carry raw model output or internals.
      expect(JSON.stringify(client)).not.toContain('not json at all');
      expect(client).not.toHaveProperty('detail');
    }
  });
});

describe('SSE framing', () => {
  it('round-trips events and keeps partial frames buffered', () => {
    const events: PipelineEvent[] = [
      { type: 'stage_started', stage: 'analyze_venue' },
      { type: 'stage_completed', stage: 'analyze_venue', durationMs: 42 },
    ];

    const stream = events.map(encodeSseEvent).join('') + 'data: {"type":"par';
    const decoded = decodeSseChunk(stream);

    expect(decoded.events).toEqual(events);
    expect(decoded.rest).toBe('data: {"type":"par');
  });
});

describe('end-to-end run', () => {
  it('runs every stage in order and returns a complete concept', async () => {
    const events: PipelineEvent[] = [];

    const run = await runConceptPipeline({
      input: {
        brief: EVENT_CASES[0]!.brief,
        image: { data: TINY_PNG, mimeType: 'image/png', filename: 'venue.png' },
      },
      emit: (event) => events.push(event),
    });

    const startedStages = events
      .filter((e): e is Extract<PipelineEvent, { type: 'stage_started' }> => e.type === 'stage_started')
      .map((e) => e.stage);
    expect(startedStages).toEqual([...PIPELINE_STAGES]);

    // Every started stage also completed.
    const completedStages = events
      .filter((e): e is Extract<PipelineEvent, { type: 'stage_completed' }> => e.type === 'stage_completed')
      .map((e) => e.stage);
    expect(completedStages).toEqual([...PIPELINE_STAGES]);

    expect(events.some((e) => e.type === 'venue_analysis')).toBe(true);
    expect(events.some((e) => e.type === 'production_concept')).toBe(true);
    expect(events.some((e) => e.type === 'visualization_prompt')).toBe(true);
    expect(events.at(-1)?.type).toBe('completed');

    // Object keys are tenant-prefixed, so a leaked key is scoped to one account.
    expect(run.visualization.url).toMatch(/^\/api\/files\/acct_default\/generations\//);
    expect(run.venueImage.url).toMatch(/^\/api\/files\/acct_default\/uploads\//);
    expect(run.concept.clientSummary.length).toBeGreaterThan(50);
    // Provider and model are recorded on every generation for later comparison.
    expect(run.visualization.provider).toBe('mock');
    expect(run.visualization.model).toBe('mock-image-1');
  });

  it('scopes the run to an account and meters every provider call', async () => {
    const run = await runConceptPipeline({
      input: {
        brief: EVENT_CASES[0]!.brief,
        image: { data: TINY_PNG, mimeType: 'image/png', filename: 'venue.png' },
      },
      emit: () => {},
    });

    expect(run.accountId).toBe(BOOTSTRAP_ACCOUNT_ID);
    expect(run.projectId).toMatch(/^proj_/);

    // One metered event per billable stage: vision, design, image generation.
    expect(run.usage.map((event) => event.stage)).toEqual([
      'analyze_venue',
      'design_concept',
      'generate_visualization',
    ]);

    for (const event of run.usage) {
      expect(event.accountId).toBe(BOOTSTRAP_ACCOUNT_ID);
      expect(event.runId).toBe(run.runId);
      // Cost is left null rather than guessed until a rate card is configured.
      expect(event.estimatedCostUsd).toBeNull();
    }
  });

  it('keeps runs scoped to their account in the repository', async () => {
    const repository = new InMemoryConceptRunRepository();
    const scope = { accountId: 'acct_a', userId: null };
    const otherScope = { accountId: 'acct_b', userId: null };

    const run = await runConceptPipeline({
      input: {
        brief: EVENT_CASES[0]!.brief,
        image: { data: TINY_PNG, mimeType: 'image/png', filename: 'venue.png' },
      },
      emit: () => {},
      scope,
    });

    await repository.save(run, scope);

    expect(await repository.get(run.runId, scope)).not.toBeNull();
    // The other tenant cannot read it even knowing the id.
    expect(await repository.get(run.runId, otherScope)).toBeNull();
    expect(await repository.listRecent(10, otherScope)).toEqual([]);
  });

  it('sums usage across a retried provider call', () => {
    expect(
      sumUsage({ inputTokens: 100, totalTokens: 150 }, { inputTokens: 40, totalTokens: 60 }),
    ).toEqual({ inputTokens: 140, totalTokens: 210 });

    // A stage that reported nothing must not invent zeroes.
    expect(sumUsage(undefined, undefined)).toEqual({});
    expect(isUsageEmpty(sumUsage(undefined))).toBe(true);
  });

  it('emits a demo notice when providers are not configured', async () => {
    const events: PipelineEvent[] = [];

    await runConceptPipeline({
      input: {
        brief: EVENT_CASES[1]!.brief,
        image: { data: TINY_PNG, mimeType: 'image/png', filename: null },
      },
      emit: (event) => events.push(event),
    });

    const notice = events.find(
      (e): e is Extract<PipelineEvent, { type: 'notice' }> => e.type === 'notice',
    );
    expect(notice?.message).toMatch(/demo mode/i);
  });

  it('emits a failed event with recovery actions on a bad upload', async () => {
    const events: PipelineEvent[] = [];

    await expect(
      runConceptPipeline({
        input: {
          brief: EVENT_CASES[0]!.brief,
          image: { data: TINY_PNG, mimeType: 'image/gif', filename: 'venue.gif' },
        },
        emit: (event) => events.push(event),
      }),
    ).rejects.toBeInstanceOf(AppError);

    const failure = events.find(
      (e): e is Extract<PipelineEvent, { type: 'failed' }> => e.type === 'failed',
    );
    expect(failure?.stage).toBe('store_image');
    expect(failure?.error.code).toBe('INVALID_IMAGE_FORMAT');
    expect(failure?.error.recovery.length).toBeGreaterThan(0);
  });
});

describe('demo image provider', () => {
  it('labels its output rather than faking a render', async () => {
    const { value, meta } = await new MockImageProvider().generate({
      sourceImage: { data: TINY_PNG, mimeType: 'image/png' },
      prompt: '## TASK\nEdit the supplied photograph of this venue.',
    });

    const svg = new TextDecoder().decode(value.data);
    expect(meta.isDemo).toBe(true);
    expect(svg).toContain('Demo mode');
    expect(svg).toContain('NO IMAGE-GENERATION PROVIDER IS CONFIGURED');
  });
});
