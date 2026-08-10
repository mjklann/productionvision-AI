/**
 * Production concept schema.
 *
 * This is the part that separates the product from an image generator: the
 * answer to "how could we produce this event?" rather than "what could this
 * room look like?".
 *
 * Deliberate constraints encoded here:
 *  - every discipline is present, and a discipline that is NOT recommended has
 *    to say so in words rather than be omitted;
 *  - `conceptualCaveats` is required and non-empty, so nothing leaves this
 *    layer implying engineering verification that has not happened.
 */

import { z } from 'zod';

const line = (max = 900) => z.string().min(1).max(max);
/** Discipline fields that may legitimately read "not recommended for this event". */
const optionalLine = (max = 900) => z.string().max(max);

export const spatialLayoutSchema = z.object({
  stageLocation: line(),
  audienceOrientation: line(),
  guestCirculation: line(),
  danceFloor: optionalLine(),
  barAndCocktail: optionalLine(),
  registration: optionalLine(),
  frontOfHouse: optionalLine(),
  additionalZones: z.array(z.string().min(1).max(300)).max(10).default([]),
});
export type SpatialLayout = z.infer<typeof spatialLayoutSchema>;

export const lightingConceptSchema = z.object({
  approach: line(),
  architectural: line(),
  stage: line(),
  audience: line(),
  accent: line(),
  atmosphere: line(),
});
export type LightingConcept = z.infer<typeof lightingConceptSchema>;

export const audioConceptSchema = z.object({
  approach: line(),
  performanceSetup: optionalLine(),
  audienceCoverage: line(),
});
export type AudioConcept = z.infer<typeof audioConceptSchema>;

export const videoConceptSchema = z.object({
  /** "Not recommended for this event" is a valid, expected answer. */
  primaryElement: line(),
  contentRequirements: optionalLine(),
  placement: optionalLine(),
});
export type VideoConcept = z.infer<typeof videoConceptSchema>;

export const scenicConceptSchema = z.object({
  stageScenic: line(),
  furniture: line(),
  bars: optionalLine(),
  decorativeElements: line(),
  brandingOpportunities: optionalLine(),
});
export type ScenicConcept = z.infer<typeof scenicConceptSchema>;

export const productionConceptSchema = z.object({
  /** Short name a salesperson could put on a proposal cover. */
  conceptTitle: z.string().min(1).max(140),
  eventVision: z.string().min(1).max(2000),
  spatialLayout: spatialLayoutSchema,
  lighting: lightingConceptSchema,
  audio: audioConceptSchema,
  video: videoConceptSchema,
  scenic: scenicConceptSchema,
  /** Practical notes: load-in thinking, sightlines, phasing, room turns. */
  productionNotes: z.array(z.string().min(1).max(500)).min(1).max(12),
  /** Required. Everything that must be verified by a professional on site. */
  conceptualCaveats: z.array(z.string().min(1).max(500)).min(1).max(12),
  /** Client-facing paragraph — plain language, no internal jargon. */
  clientSummary: z.string().min(1).max(2000),
});

export type ProductionConcept = z.infer<typeof productionConceptSchema>;

/**
 * Caveats every concept carries regardless of what the model returns. These
 * are merged in server-side so the disclaimer cannot be dropped by a model
 * that decided to be optimistic.
 */
export const MANDATORY_CAVEATS = [
  'All layouts, capacities and equipment positions are conceptual and require a site survey before they are quoted or committed.',
  'No structural, rigging, electrical, fire-code or egress capacity has been verified. A qualified professional must confirm all of these on site.',
  'Dimensions implied by the visualization are approximate and derived from a single photograph.',
] as const;

export function withMandatoryCaveats(concept: ProductionConcept): ProductionConcept {
  const existing = new Set(concept.conceptualCaveats.map((c) => c.toLowerCase().trim()));
  const merged = [...concept.conceptualCaveats];
  for (const caveat of MANDATORY_CAVEATS) {
    if (!existing.has(caveat.toLowerCase())) merged.push(caveat);
  }
  return { ...concept, conceptualCaveats: merged };
}
