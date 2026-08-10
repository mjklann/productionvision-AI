/**
 * The pipeline.
 *
 *   Venue image → Vision analysis → Event brief → Production concept
 *                 → Visualization prompt → Image generation → Results
 *
 * Every stage emits real start/complete events with measured durations, wraps
 * its failure into a typed AppError, and logs provider/model/duration
 * server-side. Nothing here knows which vendor is behind an interface.
 */

import { getImageGenerationProvider, getLLMProvider, getVisionProvider, describeProviders } from '@/lib/ai/registry';
import type { ImagePayload, ProviderMeta } from '@/lib/ai/types';
import { isUsageEmpty } from '@/lib/ai/usage';
import { getConfig } from '@/lib/config';
import { newId, type ConceptRun, type UsageEvent } from '@/lib/domain/models';
import { getConceptRunRepository } from '@/lib/domain/repository';
import { AppError, toAppError } from '@/lib/errors';
import { getTenantScope, type TenantScope } from '@/lib/tenancy';
import { requestLogger } from '@/lib/logging/logger';
import { buildVisualizationPrompt } from '@/lib/prompts/visualization';
import {
  deriveGeometryAnchors,
  ensurePreservationInstructions,
} from '@/lib/production-design/geometry-anchors';
import type { PipelineEvent, PipelineInput, PipelineStage } from '@/lib/production-design/stages';
import { getStorageProvider, isSupportedImageMimeType } from '@/lib/storage';

export type EmitFn = (event: PipelineEvent) => void;

export interface RunOptions {
  input: PipelineInput;
  emit: EmitFn;
  signal?: AbortSignal;
  /** Resolved from the session when omitted. */
  scope?: TenantScope;
}

/** Validate the upload before anything expensive happens. */
export function validateUpload(image: { data: Uint8Array; mimeType: string }): void {
  const config = getConfig();

  if (image.data.byteLength === 0) {
    throw new AppError({
      code: 'MISSING_IMAGE',
      message: 'The uploaded file was empty.',
      recovery: ['Choose a venue photograph and upload it again.'],
    });
  }

  if (!isSupportedImageMimeType(image.mimeType)) {
    throw new AppError({
      code: 'INVALID_IMAGE_FORMAT',
      message: `“${image.mimeType || 'unknown'}” is not a supported image format.`,
      recovery: ['Upload a JPEG, PNG or WebP photograph of the venue.'],
    });
  }

  if (image.data.byteLength > config.limits.maxUploadBytes) {
    const limitMb = Math.round(config.limits.maxUploadBytes / (1024 * 1024));
    throw new AppError({
      code: 'IMAGE_TOO_LARGE',
      message: `That photograph is larger than the ${limitMb} MB limit.`,
      recovery: [
        `Export the photo at a smaller size — anything up to ${limitMb} MB works.`,
        'Raise MAX_UPLOAD_MB in .env.local if larger files are needed.',
      ],
    });
  }
}

export async function runConceptPipeline(options: RunOptions): Promise<ConceptRun> {
  const { input, emit, signal } = options;
  const scope = options.scope ?? (await getTenantScope());
  const runId = newId('run');
  const projectId = newId('proj');
  const log = requestLogger(runId);
  const startedAt = Date.now();
  const providers = describeProviders();

  // Append-only meter. One entry per billable provider call, written with the
  // run so cost per concept is answerable without reconstructing anything.
  const usage: UsageEvent[] = [];
  const meter = (stage: string, meta: ProviderMeta) => {
    if (isUsageEmpty(meta.usage) && !meta.isDemo) return;
    usage.push({
      id: newId('use'),
      accountId: scope.accountId,
      runId,
      stage,
      provider: meta.provider,
      model: meta.model,
      units: meta.usage ?? {},
      durationMs: meta.durationMs,
      isDemo: meta.isDemo,
      // Left null deliberately: a rate card belongs in configuration, not a guess.
      estimatedCostUsd: null,
      createdAt: new Date().toISOString(),
    });
  };

  emit({ type: 'run_started', runId, providers });
  log.info('pipeline started', {
    accountId: scope.accountId,
    visionProvider: providers.vision.provider,
    visionModel: providers.vision.model,
    llmProvider: providers.llm.provider,
    llmModel: providers.llm.model,
    imageProvider: providers.image.provider,
    imageModel: providers.image.model,
    eventType: input.brief.eventType,
    budgetLevel: input.brief.budgetLevel,
  });

  const demoStageNames = [
    providers.vision.isDemo ? 'venue analysis' : null,
    providers.llm.isDemo ? 'production concept' : null,
    providers.image.isDemo ? 'visualization' : null,
  ].filter((s): s is string => s !== null);

  if (demoStageNames.length > 0) {
    emit({
      type: 'notice',
      message: `Demo mode for ${demoStageNames.join(', ')} — no provider key is configured for ${
        demoStageNames.length === 1 ? 'this stage' : 'these stages'
      }. Output is sample data, not analysis of your photograph.`,
    });
  }

  // Held in an object rather than a `let` so the catch block sees the stage
  // that was actually running rather than a narrowed initial value.
  const progress: { stage: PipelineStage | null } = { stage: null };

  const stage = async <T>(name: PipelineStage, fn: () => Promise<T>): Promise<T> => {
    progress.stage = name;
    const stageStart = Date.now();
    emit({ type: 'stage_started', stage: name });
    const result = await fn();
    const durationMs = Date.now() - stageStart;
    emit({ type: 'stage_completed', stage: name, durationMs });
    log.info('stage completed', { stage: name, durationMs });
    return result;
  };

  try {
    const storage = getStorageProvider();

    // ---- Stage 1: receive and store the photograph --------------------------
    const venueImage = await stage('store_image', async () => {
      validateUpload(input.image);
      return storage.put({
        accountId: scope.accountId,
        namespace: 'uploads',
        data: input.image.data,
        mimeType: input.image.mimeType,
        filenameHint: input.image.filename ?? undefined,
      });
    });

    const sourceImage: ImagePayload = { data: input.image.data, mimeType: input.image.mimeType };

    // ---- Stage 2: vision analysis of the actual photograph ------------------
    const analysisResult = await stage('analyze_venue', async () => {
      const provider = getVisionProvider();
      try {
        return await provider.analyzeVenue(sourceImage, signal);
      } catch (err) {
        throw toAppError(err, {
          code: 'VISION_FAILED',
          message: 'The venue analysis step could not complete.',
          recovery: ['Try again, or switch VISION_PROVIDER in .env.local.'],
          retryable: true,
        });
      }
    });

    meter('analyze_venue', analysisResult.meta);
    log.info('venue analysed', {
      stage: 'analyze_venue',
      provider: analysisResult.meta.provider,
      model: analysisResult.meta.model,
      durationMs: analysisResult.meta.durationMs,
      repaired: analysisResult.meta.repaired ?? false,
      venueType: analysisResult.value.venueType,
      featureCount: analysisResult.value.features.length,
      dimensionsDeterminable: analysisResult.value.spatial.dimensionsDeterminable,
    });

    emit({
      type: 'venue_analysis',
      analysis: analysisResult.value,
      provider: analysisResult.meta.provider,
      model: analysisResult.meta.model,
      isDemo: analysisResult.meta.isDemo,
    });

    // ---- Stage 3: guarantee geometry anchors + preservation rules -----------
    const analysis = await stage('identify_architecture', async () => {
      const enriched = {
        ...analysisResult.value,
        geometryAnchors: deriveGeometryAnchors(analysisResult.value),
        preservationInstructions: ensurePreservationInstructions(analysisResult.value),
      };
      log.debug('geometry anchors derived', {
        stage: 'identify_architecture',
        anchorCount: enriched.geometryAnchors.length,
        preservationCount: enriched.preservationInstructions.length,
      });
      return enriched;
    });

    // ---- Stage 4: production design ----------------------------------------
    const conceptResult = await stage('design_concept', async () => {
      const provider = getLLMProvider();
      try {
        return await provider.designProductionConcept({ analysis, brief: input.brief }, signal);
      } catch (err) {
        throw toAppError(err, {
          code: 'LLM_FAILED',
          message: 'The production concept step could not complete.',
          recovery: ['Try again, or switch LLM_PROVIDER in .env.local.'],
          retryable: true,
        });
      }
    });

    meter('design_concept', conceptResult.meta);
    log.info('concept designed', {
      stage: 'design_concept',
      provider: conceptResult.meta.provider,
      model: conceptResult.meta.model,
      durationMs: conceptResult.meta.durationMs,
      repaired: conceptResult.meta.repaired ?? false,
    });

    emit({
      type: 'production_concept',
      concept: conceptResult.value,
      provider: conceptResult.meta.provider,
      model: conceptResult.meta.model,
      isDemo: conceptResult.meta.isDemo,
    });

    // ---- Stage 5: visualization prompt (deterministic) ----------------------
    const visualization = await stage('build_prompt', async () =>
      buildVisualizationPrompt(analysis, input.brief, conceptResult.value),
    );

    emit({
      type: 'visualization_prompt',
      prompt: visualization.prompt,
      sections: visualization.sections,
    });

    // ---- Stage 6: image generation -----------------------------------------
    const generationResult = await stage('generate_visualization', async () => {
      const provider = getImageGenerationProvider();
      try {
        return await provider.generate(
          {
            sourceImage,
            prompt: visualization.prompt,
            negativePrompt: visualization.negativePrompt,
          },
          signal,
        );
      } catch (err) {
        throw toAppError(err, {
          code: 'IMAGE_GENERATION_FAILED',
          message: 'The visualization could not be generated.',
          recovery: [
            'Try generating again — image models fail intermittently.',
            'Or switch IMAGE_PROVIDER in .env.local.',
          ],
          retryable: true,
        });
      }
    });

    meter('generate_visualization', generationResult.meta);
    log.info('visualization generated', {
      stage: 'generate_visualization',
      provider: generationResult.meta.provider,
      model: generationResult.meta.model,
      providerGenerationId: generationResult.meta.providerGenerationId ?? null,
      durationMs: generationResult.meta.durationMs,
      byteSize: generationResult.value.data.byteLength,
    });

    // ---- Stage 7: assemble the client-facing result -------------------------
    const run = await stage('prepare_summary', async () => {
      const stored = await storage.put({
        accountId: scope.accountId,
        namespace: 'generations',
        data: generationResult.value.data,
        mimeType: generationResult.value.mimeType,
      });

      const assembled: ConceptRun = {
        runId,
        accountId: scope.accountId,
        projectId,
        createdAt: new Date().toISOString(),
        venueImage: {
          url: venueImage.url,
          storageKey: venueImage.key,
          mimeType: venueImage.mimeType,
          originalFilename: input.image.filename,
        },
        analysis,
        analysisMeta: {
          provider: analysisResult.meta.provider,
          model: analysisResult.meta.model,
          durationMs: analysisResult.meta.durationMs,
          isDemo: analysisResult.meta.isDemo,
        },
        brief: input.brief,
        concept: conceptResult.value,
        conceptMeta: {
          provider: conceptResult.meta.provider,
          model: conceptResult.meta.model,
          durationMs: conceptResult.meta.durationMs,
          isDemo: conceptResult.meta.isDemo,
        },
        visualization: {
          url: stored.url,
          storageKey: stored.key,
          mimeType: stored.mimeType,
          prompt: visualization.prompt,
          negativePrompt: visualization.negativePrompt,
          provider: generationResult.meta.provider,
          model: generationResult.meta.model,
          providerGenerationId: generationResult.meta.providerGenerationId ?? null,
          durationMs: generationResult.meta.durationMs,
          isDemo: generationResult.meta.isDemo,
        },
        totalDurationMs: Date.now() - startedAt,
        usage,
      };

      const repository = getConceptRunRepository();
      try {
        await repository.save(assembled, scope);
      } catch (err) {
        // The concept itself is already complete and the provider calls are
        // paid for — a persistence failure should not throw that away. Log it
        // and still return the run to the user.
        log.error('failed to persist run', {
          repository: repository.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return assembled;
    });

    log.info('pipeline completed', {
      durationMs: run.totalDurationMs,
      usageEvents: usage.length,
      totalTokens: usage.reduce((sum, event) => sum + (event.units.totalTokens ?? 0), 0),
      images: usage.reduce((sum, event) => sum + (event.units.images ?? 0), 0),
    });
    emit({ type: 'completed', run });
    return run;
  } catch (err) {
    const appError = toAppError(err, {
      code: 'UNKNOWN',
      message: 'Something went wrong while building this concept.',
      recovery: ['Try again. If it keeps failing, check the server log for detail.'],
      retryable: true,
    });

    // Full technical detail stays here; only toClient() crosses the network.
    log.error('pipeline failed', {
      stage: progress.stage ?? 'unstarted',
      code: appError.code,
      error: appError.message,
      detail: appError.detail,
      cause: appError.cause instanceof Error ? appError.cause.message : undefined,
    });

    emit({ type: 'failed', stage: progress.stage, error: appError.toClient() });
    throw appError;
  }
}
