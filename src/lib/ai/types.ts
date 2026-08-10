/**
 * AI provider interfaces.
 *
 * Three independent seams — vision, language, image generation — so a change
 * of vendor for one never touches the other two, and no React component ever
 * imports a provider directly.
 */

import type { EventBrief } from '@/lib/schemas/event-brief';
import type { ProductionConcept } from '@/lib/schemas/production-concept';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';

/** An image in memory, as it moves through the pipeline. */
export interface ImagePayload {
  data: Uint8Array;
  mimeType: string;
}

/**
 * Billable units consumed by one provider call.
 *
 * Captured from the first run rather than retrofitted: a subscription or
 * pay-as-you-go model prices off this, and usage history cannot be backfilled.
 * Fields are optional because providers report different things.
 */
export interface ProviderUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  /** Images produced — the dominant cost in this pipeline. */
  images?: number;
}

export interface ProviderMeta {
  provider: string;
  model: string;
  durationMs: number;
  /** True when the result is demo output rather than a real model call. */
  isDemo: boolean;
  /** Provider-side identifier where one exists, for later comparison. */
  providerGenerationId?: string | null;
  /** True when a malformed response had to be repaired before it validated. */
  repaired?: boolean;
  usage?: ProviderUsage;
}

export interface ProviderResult<T> {
  value: T;
  meta: ProviderMeta;
}

export interface VisionProvider {
  readonly name: string;
  readonly model: string;
  /** Analyze the actual photograph. Must not invent measurements. */
  analyzeVenue(image: ImagePayload, signal?: AbortSignal): Promise<ProviderResult<VenueAnalysis>>;
}

export interface ProductionConceptInput {
  analysis: VenueAnalysis;
  brief: EventBrief;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  /** Turn venue analysis + brief into a structured production concept. */
  designProductionConcept(
    input: ProductionConceptInput,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ProductionConcept>>;
}

export interface ImageGenerationRequest {
  /** The original venue photograph — this is an image-to-image operation. */
  sourceImage: ImagePayload;
  prompt: string;
  negativePrompt?: string | null;
}

export interface ImageGenerationProvider {
  readonly name: string;
  readonly model: string;
  /**
   * Generate a visualization from the venue photo + prompt.
   *
   * No provider is assumed to preserve geometry perfectly; callers record the
   * model used on every generation so outputs stay comparable.
   */
  generate(
    request: ImageGenerationRequest,
    signal?: AbortSignal,
  ): Promise<ProviderResult<ImagePayload>>;
}

export function toBase64(data: Uint8Array): string {
  return Buffer.from(data).toString('base64');
}

export function fromBase64(base64: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64, 'base64'));
}
