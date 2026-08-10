/**
 * Domain model.
 *
 * The prototype persists almost nothing, but the shapes are the ones a
 * PostgreSQL schema would use, so adding a real database later is a mapping
 * job rather than a redesign:
 *
 *   User ─< Project ─< VenueImage ─< VenueAnalysis
 *                   └─< EventBrief ─< ProductionConcept ─< Generation
 */

import type { EventBrief } from '@/lib/schemas/event-brief';
import type { ProductionConcept } from '@/lib/schemas/production-concept';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';

export type Id = string;

export interface User {
  id: Id;
  email: string;
  displayName: string;
  organizationName: string | null;
  createdAt: string;
}

export interface Project {
  id: Id;
  userId: Id | null;
  name: string;
  clientName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VenueImage {
  id: Id;
  projectId: Id;
  storageKey: string;
  url: string;
  mimeType: string;
  byteSize: number;
  originalFilename: string | null;
  createdAt: string;
}

export interface VenueAnalysisRecord {
  id: Id;
  venueImageId: Id;
  provider: string;
  model: string;
  analysis: VenueAnalysis;
  durationMs: number;
  createdAt: string;
}

export interface EventBriefRecord {
  id: Id;
  projectId: Id;
  brief: EventBrief;
  createdAt: string;
}

export interface ProductionConceptRecord {
  id: Id;
  eventBriefId: Id;
  venueAnalysisId: Id;
  provider: string;
  model: string;
  concept: ProductionConcept;
  durationMs: number;
  createdAt: string;
}

/**
 * One image-generation attempt. Provider, model and generation id are recorded
 * on every row so different models can be compared later.
 */
export interface Generation {
  id: Id;
  productionConceptId: Id;
  venueImageId: Id;
  provider: string;
  model: string;
  providerGenerationId: string | null;
  visualizationPrompt: string;
  negativePrompt: string | null;
  storageKey: string;
  url: string;
  mimeType: string;
  durationMs: number;
  /** True when the output came from the demo adapter rather than a real model. */
  isDemo: boolean;
  createdAt: string;
}

/** One billable provider call. Append-only ledger backing usage pricing. */
export interface UsageEvent {
  id: Id;
  accountId: Id;
  runId: Id | null;
  stage: string;
  provider: string;
  model: string;
  units: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    images?: number;
  };
  durationMs: number;
  isDemo: boolean;
  /** Null until per-model rate cards are configured. Never estimated blindly. */
  estimatedCostUsd: number | null;
  createdAt: string;
}

/** Everything one pipeline run produces, as returned to the client. */
export interface ConceptRun {
  runId: Id;
  accountId: Id;
  projectId: Id;
  createdAt: string;
  venueImage: Pick<VenueImage, 'url' | 'mimeType' | 'originalFilename'> & { storageKey: string };
  analysis: VenueAnalysis;
  analysisMeta: { provider: string; model: string; durationMs: number; isDemo: boolean };
  brief: EventBrief;
  concept: ProductionConcept;
  conceptMeta: { provider: string; model: string; durationMs: number; isDemo: boolean };
  visualization: {
    url: string;
    storageKey: string;
    mimeType: string;
    prompt: string;
    negativePrompt: string | null;
    provider: string;
    model: string;
    providerGenerationId: string | null;
    durationMs: number;
    isDemo: boolean;
  };
  totalDurationMs: number;
  /** Recorded per run so cost per concept is answerable from day one. */
  usage: UsageEvent[];
}

export function newId(prefix: string): Id {
  const random =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `${prefix}_${random}`;
}
