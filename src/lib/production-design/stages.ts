/**
 * Pipeline stage vocabulary and the event contract between server and client.
 *
 * Client-safe: no server-only imports. The UI renders progress from real
 * `stage_started` / `stage_completed` events — there are no synthetic
 * percentages anywhere in this app.
 */

import type { EventBrief } from '@/lib/schemas/event-brief';
import type { ProductionConcept } from '@/lib/schemas/production-concept';
import type { VenueAnalysis } from '@/lib/schemas/venue-analysis';
import type { ConceptRun } from '@/lib/domain/models';
import type { ErrorCode } from '@/lib/errors';

export const PIPELINE_STAGES = [
  'store_image',
  'analyze_venue',
  'identify_architecture',
  'design_concept',
  'build_prompt',
  'generate_visualization',
  'prepare_summary',
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABELS: Record<PipelineStage, string> = {
  store_image: 'Receiving venue photograph',
  analyze_venue: 'Analyzing venue',
  identify_architecture: 'Identifying architectural features',
  design_concept: 'Designing production concept',
  build_prompt: 'Building visualization prompt',
  generate_visualization: 'Creating event visualization',
  prepare_summary: 'Preparing client concept',
};

/** Sub-line shown under the active stage. */
export const STAGE_DETAIL: Record<PipelineStage, string> = {
  store_image: 'Validating format and size',
  analyze_venue: 'Reading the photograph for structure, surfaces and existing light',
  identify_architecture: 'Deriving geometry anchors and preservation rules',
  design_concept: 'Layout, lighting, audio, video and scenic',
  build_prompt: 'Combining geometry anchors with the production concept',
  generate_visualization: 'Image-to-image render on the original photograph',
  prepare_summary: 'Assembling the client-facing concept',
};

export type PipelineEvent =
  | { type: 'run_started'; runId: string; providers: ProviderSummary }
  | { type: 'stage_started'; stage: PipelineStage }
  | { type: 'stage_completed'; stage: PipelineStage; durationMs: number }
  | { type: 'venue_analysis'; analysis: VenueAnalysis; provider: string; model: string; isDemo: boolean }
  | { type: 'production_concept'; concept: ProductionConcept; provider: string; model: string; isDemo: boolean }
  | { type: 'visualization_prompt'; prompt: string; sections: { title: string; body: string }[] }
  | { type: 'notice'; message: string }
  | { type: 'completed'; run: ConceptRun }
  | { type: 'failed'; stage: PipelineStage | null; error: PipelineError };

export interface PipelineError {
  code: ErrorCode;
  message: string;
  recovery: string[];
  retryable: boolean;
}

export interface ProviderSummary {
  vision: { provider: string; model: string; isDemo: boolean };
  llm: { provider: string; model: string; isDemo: boolean };
  image: { provider: string; model: string; isDemo: boolean };
}

export interface PipelineInput {
  brief: EventBrief;
  image: { data: Uint8Array; mimeType: string; filename: string | null };
}

/** Server-Sent Events framing, shared by the route handler and the client reader. */
export function encodeSseEvent(event: PipelineEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export function decodeSseChunk(buffer: string): { events: PipelineEvent[]; rest: string } {
  const events: PipelineEvent[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';

  for (const part of parts) {
    const line = part.split('\n').find((l) => l.startsWith('data: '));
    if (!line) continue;
    try {
      events.push(JSON.parse(line.slice(6)) as PipelineEvent);
    } catch {
      // A partial frame — drop it rather than break the stream.
    }
  }

  return { events, rest };
}
